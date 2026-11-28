import Type from "typebox"
import { Value } from "typebox/value"

import {
  ConsolidationMetaSchema,
  NoteWrittenSchema,
  ObservationsConsolidatedSchema,
  ObservationsRecordedSchema,
  ObservationsRectifiedSchema,
  RectifyFailedSchema,
} from "#src/domain"
import { MemoryStore } from "./e2e-opencode-store.ts"
import type {
  CycleRecordsSummary,
  StoredConsolidatedEntry,
  StoredConsolidationMetaEntry,
  StoredCycleEntry,
  StoredDiagnosticEntry,
  StoredNoteEntry,
  StoredObservationsEntry,
  StoredRectifiedEntry,
  StoredRectifyFailedEntry,
} from "./e2e-opencode-types.ts"

const ObservationsStored = Type.Object({
  type: Type.Literal("observations"),
  data: ObservationsRecordedSchema,
})

const ConsolidatedStored = Type.Object({
  type: Type.Literal("consolidated"),
  data: ObservationsConsolidatedSchema,
})

const ConsolidationMetaStored = Type.Object({
  type: Type.Literal("consolidation-meta"),
  data: ConsolidationMetaSchema,
})

const NoteWrittenStored = Type.Object({
  type: Type.Literal("note-written"),
  data: NoteWrittenSchema,
})

const RectifiedStored = Type.Object({
  type: Type.Literal("rectified"),
  data: ObservationsRectifiedSchema,
})

const RectifyFailedStored = Type.Object({
  type: Type.Literal("rectify-failed"),
  data: RectifyFailedSchema,
})

const DiagnosticStored = Type.Object({
  type: Type.Literal("diagnostic"),
  data: Type.Object(
    {
      source: Type.String(),
      status: Type.String(),
      length: Type.Integer({ minimum: 0 }),
      head: Type.String(),
      tail: Type.String(),
    },
    { additionalProperties: false },
  ),
})

export function cycleRecordsOf(databasePath: string, sessionID: string): CycleRecordsSummary {
  const store = MemoryStore.open(databasePath, sessionID)
  try {
    return summarize(store.entries(sessionID))
  } finally {
    store.close()
  }
}

function summarize(entries: readonly StoredCycleEntry[]): CycleRecordsSummary {
  return {
    observations: entries.flatMap(observationsOf),
    consolidated: entries.flatMap(consolidatedOf),
    meta: entries.flatMap(metaOf),
    notes: entries.flatMap(noteOf),
    rectified: entries.flatMap(rectifiedOf),
    rectifyFailed: entries.flatMap(rectifyFailedOf),
    diagnostics: entries.flatMap(diagnosticOf),
    userWords: entries.filter((entry) => entry.type === "user-words").length,
  }
}

function observationsOf(entry: StoredCycleEntry): StoredObservationsEntry[] {
  const parsed = JSON.parse(entry.value)
  if (!Value.Check(ObservationsStored, parsed)) return []
  return [
    {
      key: entry.key,
      fromId: parsed.data.fromId,
      coversUpToId: parsed.data.coversUpToId,
      ids: parsed.data.observations.map((observation) => observation.id),
    },
  ]
}

function consolidatedOf(entry: StoredCycleEntry): StoredConsolidatedEntry[] {
  const parsed = JSON.parse(entry.value)
  if (!Value.Check(ConsolidatedStored, parsed)) return []
  return [{ key: entry.key, observationIds: [...parsed.data.observationIds] }]
}

function metaOf(entry: StoredCycleEntry): StoredConsolidationMetaEntry[] {
  const parsed = JSON.parse(entry.value)
  if (!Value.Check(ConsolidationMetaStored, parsed)) return []
  let notes = 0
  if (parsed.data.notes) notes = parsed.data.notes.length
  return [{ key: entry.key, observationIds: [...parsed.data.observationIds], notes }]
}

function noteOf(entry: StoredCycleEntry): StoredNoteEntry[] {
  const parsed = JSON.parse(entry.value)
  if (!Value.Check(NoteWrittenStored, parsed)) return []
  return [
    {
      key: entry.key,
      vault: parsed.data.vault,
      path: parsed.data.path,
      observationIds: [...parsed.data.observationIds],
    },
  ]
}

function rectifiedOf(entry: StoredCycleEntry): StoredRectifiedEntry[] {
  const parsed = JSON.parse(entry.value)
  if (!Value.Check(RectifiedStored, parsed)) return []
  return [
    {
      key: entry.key,
      recordId: parsed.data.recordId,
      origins: parsed.data.observations.map((observation) => `${observation.id}=${observation.origin}`),
    },
  ]
}

function rectifyFailedOf(entry: StoredCycleEntry): StoredRectifyFailedEntry[] {
  const parsed = JSON.parse(entry.value)
  if (!Value.Check(RectifyFailedStored, parsed)) return []
  return [{ key: entry.key, recordId: parsed.data.recordId, problem: parsed.data.problem }]
}

function diagnosticOf(entry: StoredCycleEntry): StoredDiagnosticEntry[] {
  const parsed = JSON.parse(entry.value)
  if (!Value.Check(DiagnosticStored, parsed)) return []
  return [{ key: entry.key, ...parsed.data }]
}
