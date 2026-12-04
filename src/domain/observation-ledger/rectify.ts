import type { RectifiedObservation, RectifiedOrigins } from "#src/domain/observation-ledger/origin"
import { RECTIFICATION_KEY_SEPARATOR } from "./constants.ts"
import { textTokens } from "./tokens.ts"
import type { LedgerObservation, SessionRecord, StoredObservation } from "./types.ts"

export function rectificationKey(recordId: string, observationId: string): string {
  return `${recordId}${RECTIFICATION_KEY_SEPARATOR}${observationId}`
}

export function rectifiedOrigins(records: SessionRecord[]): RectifiedOrigins {
  const origins = new Map<string, RectifiedObservation>()
  for (const record of records) {
    if (record.kind !== "rectified") continue
    for (const observation of record.data.observations) {
      origins.set(rectificationKey(record.data.recordId, observation.id), observation)
    }
  }
  return origins
}

function classificationOf(observation: StoredObservation): Partial<LedgerObservation> {
  const fields: Partial<LedgerObservation> = {}
  if (observation.category) fields.category = observation.category
  if (observation.sourceId) fields.sourceId = observation.sourceId
  if (observation.quote) fields.quote = observation.quote
  if (observation.evidence) fields.evidence = observation.evidence
  if (observation.provenance) fields.provenance = observation.provenance
  if (typeof observation.sourceIndex === "number") fields.sourceIndex = observation.sourceIndex
  if (typeof observation.quoteIndex === "number") fields.quoteIndex = observation.quoteIndex
  return fields
}

function rectifiedVersion(observation: StoredObservation, rectified: RectifiedObservation): LedgerObservation {
  const { id, content, tokens } = observation
  const { origin } = rectified
  const classified = classificationOf(observation)
  if (origin === "unconfirmed") return { id, content, tokens, origin, ...classified }
  if (origin === "partial" && typeof rectified.supportedBy === "string" && rectified.quotes) {
    return { id, content, tokens, origin, sources: [rectified.supportedBy], userWords: rectified.quotes, ...classified }
  }
  if (typeof rectified.supportedBy === "string") {
    return { id, content, tokens, origin, sources: [rectified.supportedBy], ...classified }
  }
  if (typeof rectified.content === "string" && typeof rectified.sourceId === "string") {
    return {
      id,
      content: rectified.content,
      tokens: textTokens(rectified.content),
      origin,
      sources: [rectified.sourceId],
      ...classified,
    }
  }
  return { id, content, tokens, origin, ...classified }
}

export function settledObservation(
  recordId: string,
  observation: StoredObservation,
  origins: RectifiedOrigins,
): LedgerObservation {
  const rectified = origins.get(rectificationKey(recordId, observation.id))
  if (rectified) return rectifiedVersion(observation, rectified)
  return { ...observation, origin: "unverified" }
}
