import { textTokens } from "./tokens.ts"
import type { ChunkRange, GroundedDraft, ObservationsRecorded, StoredObservation } from "./types.ts"

function baseId(timestamp: string): string {
  return `${timestamp.replace(" ", "T")}:00`
}

function freeId(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base
  let suffix = 1
  while (taken.has(`${base}.${String(suffix).padStart(2, "0")}`)) suffix++
  return `${base}.${String(suffix).padStart(2, "0")}`
}

function classificationOf(draft: GroundedDraft, id: string): StoredObservation {
  const stored: StoredObservation = { id, content: draft.content, tokens: textTokens(draft.content) }
  if (draft.category) stored.category = draft.category
  if (draft.sourceId) stored.sourceId = draft.sourceId
  if (draft.quote) stored.quote = draft.quote
  if (draft.evidence) stored.evidence = draft.evidence
  if (draft.provenance) stored.provenance = draft.provenance
  if (typeof draft.sourceIndex === "number") stored.sourceIndex = draft.sourceIndex
  if (typeof draft.quoteIndex === "number") stored.quoteIndex = draft.quoteIndex
  return stored
}

export function assignObservationIds(drafts: GroundedDraft[], used: ReadonlySet<string>): StoredObservation[] {
  const taken = new Set(used)
  const observations: StoredObservation[] = []
  for (const draft of drafts) {
    const id = freeId(baseId(draft.timestamp), taken)
    taken.add(id)
    observations.push(classificationOf(draft, id))
  }
  return observations
}

export function recordedData(range: ChunkRange, observations: StoredObservation[]): ObservationsRecorded {
  return { fromId: range.fromId, coversUpToId: range.coversUpToId, observations }
}
