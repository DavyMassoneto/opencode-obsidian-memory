import { EXCERPT_CHARS, FIELD_SEPARATOR } from "./constants.ts"
import { recordText } from "./serialize.ts"
import { inventoryBlocks, inventoryExcerpt } from "./tool-evidence.ts"
import type { ChunkRange, ObserverDraft, SessionRecord } from "./types.ts"
import { containsUserQuote } from "./user-messages.ts"

function readOutput(record: SessionRecord): string {
  if (record.kind !== "message") return ""
  if (record.role !== "toolResult") return ""
  if (record.toolName !== "read") return ""
  if (typeof record.readPath !== "string" || record.readPath.length === 0) return ""
  return recordText(record)
}

function firstField(block: string): string {
  const [first] = block.split(FIELD_SEPARATOR)
  if (typeof first === "string") return first
  return ""
}

function evidenceCovers(evidence: string, fields: string[]): boolean {
  for (const field of fields) {
    if (!evidence.includes(field)) return false
  }
  return true
}

function coveredBy(block: string, output: string, sourceId: string, drafts: ObserverDraft[]): boolean {
  const fields = block.split(FIELD_SEPARATOR)
  for (const draft of drafts) {
    if (draft.sourceId !== sourceId) continue
    if (draft.category !== "artifact") continue
    if (typeof draft.quote !== "string") continue
    if (!containsUserQuote(output, draft.quote)) continue
    const evidence = inventoryExcerpt(output, draft.quote)
    if (evidence.length === 0) continue
    if (evidenceCovers(evidence, fields)) return true
  }
  return false
}

function budgetedBlocks(blocks: string[]): string[] {
  const budget = EXCERPT_CHARS * 2
  const chosen: number[] = []
  let total = 0
  let front = 0
  let back = blocks.length - 1
  let takeFront = true
  while (front <= back) {
    let index = back
    if (takeFront) index = front
    const block = blocks[index]
    if (typeof block !== "string") break
    if (total + block.length > budget) break
    chosen.push(index)
    total += block.length
    if (takeFront) front += 1
    else back -= 1
    takeFront = !takeFront
  }
  return chosen
    .sort((left, right) => left - right)
    .map((index) => blocks[index])
    .filter((block): block is string => typeof block === "string")
}

function draftsFromRecord(record: SessionRecord, timestamp: string, existing: ObserverDraft[]): ObserverDraft[] {
  const output = readOutput(record)
  if (output.length === 0) return []
  const drafts: ObserverDraft[] = []
  const seen = new Set<string>()
  for (const block of budgetedBlocks(inventoryBlocks(output))) {
    if (seen.has(block)) continue
    seen.add(block)
    if (coveredBy(block, output, record.id, existing)) continue
    const quote = firstField(block)
    if (quote.length === 0) continue
    drafts.push({ timestamp, content: block, category: "artifact", sourceId: record.id, quote })
  }
  return drafts
}

export function inventoryDrafts(
  records: SessionRecord[],
  range: ChunkRange,
  timestamp: string,
  existing: ObserverDraft[],
): ObserverDraft[] {
  const from = records.findIndex((record) => record.id === range.fromId)
  const to = records.findIndex((record) => record.id === range.coversUpToId)
  if (from < 0 || to < from) return []
  const drafts: ObserverDraft[] = []
  for (const record of records.slice(from, to + 1)) {
    drafts.push(...draftsFromRecord(record, timestamp, existing))
  }
  return drafts
}
