import { CHARS_PER_TOKEN } from "#src/domain/observation-ledger"
import type { WindowEntry } from "./types.ts"

function oldestToDrop(entries: readonly WindowEntry[], keep: number): number {
  let total = 0
  let start = entries.length
  while (start > 0) {
    const entry = entries[start - 1]
    if (!entry) break
    const next = total + windowTokens(entry.text) + 1
    if (next > keep) break
    total = next
    start--
  }
  return start
}

function recentStart(entries: readonly WindowEntry[], keep: number, previousKeptRecent: boolean): number {
  const start = oldestToDrop(entries, keep)
  if (start > 0) return start
  const latestUser = entries.findLastIndex((entry) => entry.isUser)
  if (latestUser > 0) return latestUser
  if (previousKeptRecent) return 0
  return entries.length
}

export function windowTokens(text: string): number {
  return Math.max(0, Math.round(text.length / CHARS_PER_TOKEN))
}

export function keptMessageId(
  entries: readonly WindowEntry[],
  keepTokens: number,
  previousKeptRecent: boolean,
): string | null {
  const entry = entries[recentStart(entries, keepTokens, previousKeptRecent)]
  if (!entry) return null
  return entry.id
}
