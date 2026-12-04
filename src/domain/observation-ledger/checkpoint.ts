import { updateContent } from "./checkpoint-messages.ts"
import { isAnchoredUserOrder } from "./task-state.ts"
import { textTokens } from "./tokens.ts"
import type { CheckpointObjective, CheckpointState, LedgerObservation, SessionRecord } from "./types.ts"
import { containsUserQuote } from "./user-messages.ts"

function objectiveObservation(index: number, objective: CheckpointObjective): LedgerObservation {
  return {
    id: `checkpoint:objective:${index}`,
    content: objective.evidence,
    tokens: textTokens(objective.evidence),
    category: "objective",
    origin: "user",
    sourceId: objective.sourceId,
    quote: objective.quote,
    evidence: objective.evidence,
    provenance: "checkpoint",
    sourceIndex: index,
  }
}

function updateObservation(index: number, offset: number, objective: CheckpointObjective): LedgerObservation {
  return {
    id: `checkpoint:update:${index}:${offset}`,
    content: updateContent(objective.evidence),
    tokens: textTokens(objective.evidence),
    category: "objective",
    origin: "user",
    sourceId: objective.sourceId,
    quote: objective.quote,
    evidence: objective.evidence,
    provenance: "checkpoint-update",
    sourceIndex: index + 1,
    quoteIndex: offset,
  }
}

export function checkpointObservationsOf(records: SessionRecord[]): LedgerObservation[] {
  const observations: LedgerObservation[] = []
  for (const [index, record] of records.entries()) {
    if (record.kind !== "other") continue
    if (!record.checkpoint) continue
    for (const objective of record.checkpoint.objectives) observations.push(objectiveObservation(index, objective))
    if (record.checkpoint.updates) {
      for (const [offset, update] of record.checkpoint.updates.entries()) {
        observations.push(updateObservation(index, offset, update))
      }
    }
  }
  return observations
}

function checkpointObjectiveOf(item: LedgerObservation): CheckpointObjective | null {
  if (typeof item.sourceId !== "string") return null
  if (typeof item.quote !== "string") return null
  if (typeof item.evidence !== "string") return null
  if (!containsUserQuote(item.evidence, item.quote)) return null
  return { sourceId: item.sourceId, quote: item.quote, evidence: item.evidence }
}

function addUnique(items: CheckpointObjective[], item: CheckpointObjective): void {
  if (items.some((other) => other.sourceId === item.sourceId && other.quote === item.quote)) return
  items.push(item)
}

export function checkpointStateOf(observations: LedgerObservation[]): CheckpointState {
  const objectives: CheckpointObjective[] = []
  const updates: CheckpointObjective[] = []
  for (const item of observations) {
    const found = checkpointObjectiveOf(item)
    if (!found) continue
    if (item.provenance === "checkpoint-update") addUnique(updates, found)
    else if (item.category === "objective" && isAnchoredUserOrder(item)) addUnique(objectives, found)
  }
  if (updates.length === 0) return { objectives }
  return { objectives, updates }
}
