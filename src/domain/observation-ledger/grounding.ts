import { FACTUAL_CATEGORIES } from "./constants.ts"
import { isSourceRecord } from "./records.ts"
import { recordText } from "./serialize.ts"
import { isActionable, isGated, isProposalContent } from "./task-state.ts"
import { inventoryExcerpt } from "./tool-evidence.ts"
import type { ChunkRange, GroundedDraft, ObserverDraft, SessionRecord, SourceRecord } from "./types.ts"
import { containsUserQuote, spacedEvenly } from "./user-messages.ts"

function hasQuote(text: string, quote: string | undefined): boolean {
  if (typeof quote !== "string") return false
  return containsUserQuote(text, quote)
}

function isProposal(draft: ObserverDraft): boolean {
  return isProposalContent(draft.content)
}

function sustainsUserOrder(draft: ObserverDraft, record: SourceRecord, text: string): boolean {
  if (record.kind !== "message") return false
  if (record.role !== "user") return false
  return hasQuote(text, draft.quote)
}

function sustainsPending(draft: ObserverDraft, record: SourceRecord, text: string): boolean {
  if (record.kind === "message" && record.role === "user") return hasQuote(text, draft.quote)
  if (record.kind === "message" && record.role === "assistant") return isProposal(draft)
  return false
}

function sustains(draft: ObserverDraft, record: SourceRecord, text: string): boolean {
  if (isGated(draft.category)) return sustainsUserOrder(draft, record, text)
  if (draft.category === "pending") return sustainsPending(draft, record, text)
  if (typeof draft.quote !== "string") return true
  return containsUserQuote(text, draft.quote)
}

function quotePosition(text: string, quote: string | undefined): number {
  if (typeof quote !== "string") return -1
  return spacedEvenly(text).indexOf(spacedEvenly(quote))
}

function sentenceSpans(text: string): string[] {
  const sentences: string[] = []
  let start = 0
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (char !== "." && char !== "!" && char !== "?") continue
    const next = text[index + 1]
    if (next && next !== " " && next !== "\n" && next !== "\t") continue
    sentences.push(text.slice(start, index + 1))
    start = index + 1
  }
  if (start < text.length) sentences.push(text.slice(start))
  return sentences
}

function lineContaining(text: string, quote: string): string {
  for (const line of text.split("\n")) {
    if (containsUserQuote(line, quote)) return spacedEvenly(line)
  }
  return ""
}

function evidenceOf(text: string, quote: string): string {
  const matches = sentenceSpans(text).filter((sentence) => containsUserQuote(sentence, quote))
  if (matches.length === 1) {
    const [only] = matches
    if (only) return spacedEvenly(only)
  }
  return lineContaining(text, quote)
}

function needsEvidence(draft: ObserverDraft, record: SourceRecord): boolean {
  if (!isActionable(draft.category)) return false
  if (draft.category === "pending" && record.kind === "message" && record.role === "assistant") return false
  return true
}

function actionableEvidence(draft: ObserverDraft, text: string, record: SourceRecord): string {
  if (!needsEvidence(draft, record)) return ""
  if (typeof draft.quote !== "string") return ""
  return evidenceOf(text, draft.quote)
}

function isFactualCategory(category: ObserverDraft["category"]): boolean {
  if (typeof category !== "string") return false
  return FACTUAL_CATEGORIES.includes(category)
}

function toolOutput(record: SourceRecord): string {
  if (record.kind !== "message") return ""
  if (record.role === "toolResult") return recordText(record)
  if (record.role === "bashExecution") return recordText({ ...record, parts: record.parts.slice(1) })
  return ""
}

function toolEvidence(draft: ObserverDraft, record: SourceRecord): string {
  if (!isFactualCategory(draft.category)) return ""
  if (typeof draft.quote !== "string") return ""
  const excerpt = inventoryExcerpt(toolOutput(record), draft.quote)
  if (!excerpt || record.kind !== "message" || !record.readPath) return excerpt
  return `read ${JSON.stringify(record.readPath)}: ${excerpt}`
}

function stripDraft(draft: ObserverDraft): GroundedDraft {
  return { timestamp: draft.timestamp, content: draft.content }
}

function groundedDraft(
  draft: ObserverDraft,
  sourceIndex: number,
  text: string,
  evidence: string,
  provenance: "tool" | undefined,
): GroundedDraft {
  const grounded: GroundedDraft = { ...draft, sourceIndex }
  const quoteIndex = quotePosition(text, draft.quote)
  if (quoteIndex >= 0) grounded.quoteIndex = quoteIndex
  if (evidence.length > 0) grounded.evidence = evidence
  if (typeof provenance === "string") grounded.provenance = provenance
  return grounded
}

function groundDraft(draft: ObserverDraft, records: SessionRecord[], from: number, to: number): GroundedDraft {
  if (typeof draft.category !== "string") return stripDraft(draft)
  if (from < 0 || to < from) return stripDraft(draft)
  const sourceIndex = records.findIndex((record) => record.id === draft.sourceId)
  if (sourceIndex < from || sourceIndex > to) return stripDraft(draft)
  const record = records[sourceIndex]
  if (!record || !isSourceRecord(record)) return stripDraft(draft)
  const text = recordText(record)
  if (!sustains(draft, record, text)) return stripDraft(draft)
  const userEvidence = actionableEvidence(draft, text, record)
  if (needsEvidence(draft, record) && userEvidence.length === 0) return stripDraft(draft)
  let evidence = userEvidence
  let provenance: "tool" | undefined
  if (evidence.length === 0) {
    const tool = toolEvidence(draft, record)
    if (tool.length > 0) {
      evidence = tool
      provenance = "tool"
    }
  }
  return groundedDraft(draft, sourceIndex, text, evidence, provenance)
}

export function groundTaskObservations(
  drafts: ObserverDraft[],
  records: SessionRecord[],
  range: ChunkRange,
): GroundedDraft[] {
  const from = records.findIndex((record) => record.id === range.fromId)
  const to = records.findIndex((record) => record.id === range.coversUpToId)
  const grounded: GroundedDraft[] = []
  for (const draft of drafts) grounded.push(groundDraft(draft, records, from, to))
  return grounded
}
