import { isSourceRecord } from "./records.ts"
import type { SessionRecord } from "./types.ts"

function sourceTokensFrom(records: SessionRecord[], start: number): number {
  let tokens = 0
  for (const record of records.slice(start)) {
    if (isSourceRecord(record)) tokens += record.tokens
  }
  return tokens
}

export function rawTokensSinceLastCompaction(records: SessionRecord[]): number {
  const compactionIndex = records.findLastIndex((record) => record.kind === "compaction")
  const compaction = records[compactionIndex]
  if (compaction?.kind !== "compaction") return sourceTokensFrom(records, 0)
  const { firstKeptEntryId } = compaction
  if (!firstKeptEntryId) return sourceTokensFrom(records, compactionIndex + 1)
  const firstKeptIndex = records.findIndex((record) => record.id === firstKeptEntryId)
  if (firstKeptIndex < 0) return sourceTokensFrom(records, compactionIndex + 1)
  return sourceTokensFrom(records, firstKeptIndex)
}
