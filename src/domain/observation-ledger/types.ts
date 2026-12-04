import type { Static } from "typebox"

import type { ReadObservation } from "#src/domain/memory-agent"
import type { NoteType } from "#src/domain/note"
import type {
  ConsolidationMeta,
  ConsolidationMetaRecord,
  NoteWrittenRecord,
  ObservationOrigin,
  RectifiedRecord,
  RectifyFailedRecord,
  UserWordsRecord,
  WorkStateItemSchema,
} from "#src/domain/observation-ledger/origin"
import type {
  CheckpointObjectiveSchema,
  CheckpointStateSchema,
  JourneyReplySchema,
  LedgerObservationSchema,
  ObservationsConsolidatedSchema,
  ObservationsRecordedSchema,
  ObserverDraftSchema,
  WorkStateChangeSchema,
} from "./schemas.ts"

export type WorkStateItem = Static<typeof WorkStateItemSchema>
export type WorkStateChange = Static<typeof WorkStateChangeSchema>
export type JourneyReply = Static<typeof JourneyReplySchema>
export type CheckpointObjective = Static<typeof CheckpointObjectiveSchema>
export type CheckpointState = Static<typeof CheckpointStateSchema>

export type StoredObservation = Static<typeof LedgerObservationSchema>

export interface LedgerObservation extends StoredObservation {
  origin?: ObservationOrigin
  sources?: string[]
  userWords?: string[]
  userEntryIndex?: number
}

export interface ConsolidationWrite {
  consolidated: ObservationsConsolidated | null
  meta: ConsolidationMeta | null
}

export type ObservationsRecorded = Static<typeof ObservationsRecordedSchema>

export type ObservationsConsolidated = Static<typeof ObservationsConsolidatedSchema>

export type ObserverDraft = Static<typeof ObserverDraftSchema>

export interface GroundedDraft extends ObserverDraft {
  evidence?: string
  provenance?: "tool"
  sourceIndex?: number
  quoteIndex?: number
}

export type SavedNote = Pick<ReadObservation, "vault" | "path">

export interface RecordPart {
  kind: "text" | "toolCall" | "omitted"
  text: string
}

export interface MessageRecord {
  kind: "message"
  id: string
  role: "user" | "assistant" | "toolResult" | "bashExecution"
  toolName: string | null
  readPath?: string
  localTime: string | null
  tokens: number
  parts: RecordPart[]
  saved: SavedNote | null
}

export interface CustomMessageRecord {
  kind: "custom-message"
  id: string
  customType: string
  localTime: string | null
  tokens: number
  text: string
}

export interface BranchSummaryRecord {
  kind: "branch-summary"
  id: string
  localTime: string | null
  tokens: number
  text: string
}

export interface ObservationsRecord {
  kind: "observations"
  id: string
  data: ObservationsRecorded
  allPagesRead?: true
}

export interface ConsolidatedRecord {
  kind: "consolidated"
  id: string
  data: ObservationsConsolidated
}

export interface CompactionRecord {
  kind: "compaction"
  id: string
  firstKeptEntryId: string | null
}

export interface OtherRecord {
  kind: "other"
  id: string
  checkpoint?: CheckpointState
}

export interface CoveredRange {
  from: number
  to: number
  observations: LedgerObservation[]
  allPagesRead?: true
}

export interface Ledger {
  ranges: CoveredRange[]
  used: ReadonlySet<string>
  consolidated: ReadonlySet<string>
  journey: string
  workState: WorkStateItem[]
  corrections: LedgerObservation[]
  correctionNotes: SavedNote[]
}

export interface ChunkRange {
  fromId: string
  coversUpToId: string
}

export interface ChunkSlice extends ChunkRange {
  tokens: number
}

export interface CompactionDueRequest {
  contextTokens: number | null
  records: SessionRecord[]
  atContextTokens: number
  chunkTokens: number
}

export interface MapNote {
  path: string
  type: NoteType
  dontForget: boolean
}

export interface MapVault {
  vault: "global" | "project"
  name: string
  notes: MapNote[]
  problems: string[]
}

export interface MapBudget {
  remaining: number
  stopped: boolean
  omitted: number
}

export interface SummaryParts {
  journey: string
  workState?: WorkStateItem[]
  retained?: LedgerObservation[]
  map: string
  observations: LedgerObservation[]
  corrections: LedgerObservation[]
}

export interface TaskState {
  objective: LedgerObservation[]
  instructions: LedgerObservation[]
  done: LedgerObservation[]
  verifications: LedgerObservation[]
  artifacts: LedgerObservation[]
  pending: LedgerObservation[]
  observations: LedgerObservation[]
  classified: boolean
}

export interface FailedChunk {
  fromId: string
  failedAtMs: number
}

export interface IndexRange {
  from: number
  to: number
}

export interface Span {
  from: number
  to: number
  closed: boolean
}

export interface ChunkPlanRequest {
  records: SessionRecord[]
  ledger: Ledger
  inFlight: ChunkRange[]
  failed: FailedChunk[]
  attempted: string[]
  chunkTokens: number
  concurrency: number
  nowMs: number
  until: string | null
  drainAll?: boolean
}

export type SourceRecord = MessageRecord | CustomMessageRecord | BranchSummaryRecord

export type SessionRecord =
  | SourceRecord
  | ObservationsRecord
  | ConsolidatedRecord
  | RectifiedRecord
  | UserWordsRecord
  | ConsolidationMetaRecord
  | NoteWrittenRecord
  | RectifyFailedRecord
  | CompactionRecord
  | OtherRecord
