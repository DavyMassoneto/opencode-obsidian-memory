import type {
  ConsolidationMeta,
  NoteWritten,
  ObservationsConsolidated,
  ObservationsRecorded,
  ObservationsRectified,
  RectifyFailed,
  SessionRecord,
  UserWords,
} from "#src/usecases"

export interface ObservationsEntry {
  kind: "observations"
  data: ObservationsRecorded
}

export interface ConsolidatedEntry {
  kind: "consolidated"
  data: ObservationsConsolidated
}

export interface ConsolidationMetaEntry {
  kind: "consolidation-meta"
  data: ConsolidationMeta
}

export interface NoteWrittenEntry {
  kind: "note-written"
  data: NoteWritten
}

export interface RectifiedEntry {
  kind: "rectified"
  data: ObservationsRectified
}

export interface UserWordsEntry {
  kind: "user-words"
  data: UserWords
}

export interface RectifyFailedEntry {
  kind: "rectify-failed"
  data: RectifyFailed
}

export interface DiagnosticEntry {
  kind: "diagnostic"
  data: CycleDiagnostic
}

export interface CycleDiagnostic {
  source: string
  status: string
  length: number
  head: string
  tail: string
}

export type CycleEntry =
  | ObservationsEntry
  | ConsolidatedEntry
  | ConsolidationMetaEntry
  | NoteWrittenEntry
  | RectifiedEntry
  | UserWordsEntry
  | RectifyFailedEntry
  | DiagnosticEntry

export type CycleRecordWriter = (sessionID: string, entry: CycleEntry) => Promise<void>

export type CycleEntryFactory = (records: SessionRecord[]) => Promise<CycleEntry>

export type WriteRun = () => Promise<void>
