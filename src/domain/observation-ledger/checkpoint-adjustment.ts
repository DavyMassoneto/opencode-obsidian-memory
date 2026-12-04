import { checkpointObservationsOf } from "./checkpoint.ts"
import { messageUpdatesOf, updateTokensOf } from "./checkpoint-messages.ts"
import type { LedgerObservation, SessionRecord } from "./types.ts"
import { containsUserQuote, userText } from "./user-messages.ts"

function latestCheckpointIndex(checkpointed: LedgerObservation[]): number {
  let latest = -1
  for (const item of checkpointed) {
    if (typeof item.sourceIndex !== "number") continue
    let index = item.sourceIndex
    if (item.provenance !== "checkpoint") index -= 1
    if (index > latest) latest = index
  }
  return latest
}

function literalUserIndex(records: SessionRecord[], item: LedgerObservation): number {
  if (typeof item.sourceId !== "string") return -1
  if (typeof item.quote !== "string" || typeof item.evidence !== "string") return -1
  const index = records.findIndex((record) => record.id === item.sourceId)
  const record = records[index]
  if (record?.kind !== "message" || record.role !== "user") return -1
  const text = userText(record).text
  if (!containsUserQuote(text, item.quote)) return -1
  if (!containsUserQuote(text, item.evidence)) return -1
  if (!containsUserQuote(item.evidence, item.quote)) return -1
  return index
}

function observationHistoryOf(
  observations: LedgerObservation[],
  records: SessionRecord[],
  index: number,
  boundary: number,
): [LedgerObservation[], boolean] {
  const kept: LedgerObservation[] = []
  let unproven = false
  for (const item of observations) {
    if (item.provenance === "checkpoint" || item.provenance === "checkpoint-update") continue
    if (item.category !== "objective") {
      kept.push(item)
      continue
    }
    if (typeof item.sourceIndex === "number" && item.sourceIndex <= index) {
      kept.push(item)
      continue
    }
    const userIndex = literalUserIndex(records, item)
    if (userIndex < 0 || userIndex >= boundary) unproven = true
    kept.push({ ...item, category: "fact" })
  }
  return [kept, unproven]
}

function mergeUpdates(previous: LedgerObservation[], fresh: LedgerObservation[]): LedgerObservation[] {
  const merged = new Map<string, LedgerObservation>()
  for (const item of previous) {
    if (typeof item.sourceId === "string") merged.set(item.sourceId, item)
  }
  for (const item of fresh) {
    if (typeof item.sourceId === "string") merged.set(item.sourceId, item)
  }
  return [...merged.values()]
}

export function checkpointAdjustmentOf(
  observations: LedgerObservation[],
  records: SessionRecord[],
  boundary: number,
): [LedgerObservation[], boolean] {
  const checkpointed = checkpointObservationsOf(records)
  if (checkpointed.length === 0) return [observations, false]
  const index = latestCheckpointIndex(checkpointed)
  const previousObjectives = checkpointed.filter(
    (item) => item.provenance === "checkpoint" && item.sourceIndex === index,
  )
  const previousUpdates = checkpointed.filter(
    (item) => item.provenance === "checkpoint-update" && item.sourceIndex === index + 1,
  )
  const skip = new Set<string>()
  for (const item of previousObjectives) if (typeof item.sourceId === "string") skip.add(item.sourceId)
  const [kept, unproven] = observationHistoryOf(observations, records, index, boundary)
  const fresh = [...messageUpdatesOf(records, index, boundary, skip).values()]
  const merged = mergeUpdates(previousUpdates, fresh)
  if (updateTokensOf(merged) > 1200) return [[...kept, ...previousObjectives], true]
  return [[...kept, ...previousObjectives, ...merged], unproven]
}

export function adjustCheckpointObservations(
  observations: LedgerObservation[],
  records: SessionRecord[],
  boundary: number,
): LedgerObservation[] {
  return checkpointAdjustmentOf(observations, records, boundary)[0]
}
