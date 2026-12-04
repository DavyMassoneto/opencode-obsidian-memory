import { textTokens } from "./tokens.ts"
import type { LedgerObservation, SessionRecord } from "./types.ts"
import { spacedEvenly, userText } from "./user-messages.ts"

export function updateContent(evidence: string): string {
  return `Later user words (replace the previous objective only if they change it): "${spacedEvenly(evidence)}"`
}

export function literalUpdateOf(sourceId: string, index: number, text: string): LedgerObservation {
  return {
    id: `checkpoint:update:${sourceId}`,
    content: updateContent(text),
    tokens: textTokens(text),
    category: "objective",
    origin: "user",
    sourceId,
    quote: text,
    evidence: text,
    provenance: "checkpoint-update",
    sourceIndex: index,
  }
}

export function messageUpdatesOf(
  records: SessionRecord[],
  after: number,
  boundary: number,
  skip: ReadonlySet<string>,
): Map<string, LedgerObservation> {
  const updates = new Map<string, LedgerObservation>()
  const limit = Math.min(boundary, records.length)
  for (let recordIndex = after + 1; recordIndex < limit; recordIndex++) {
    const record = records[recordIndex]
    if (record?.kind !== "message" || record.role !== "user") continue
    if (skip.has(record.id)) continue
    const text = userText(record).text.trim()
    if (text.length > 0) updates.set(record.id, literalUpdateOf(record.id, recordIndex, text))
  }
  return updates
}

export function updateTokensOf(updates: LedgerObservation[]): number {
  let total = 0
  for (const item of updates) {
    if (typeof item.evidence === "string") total += textTokens(item.evidence)
  }
  return total
}
