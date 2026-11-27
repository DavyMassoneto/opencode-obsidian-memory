import type { SessionDomain } from "@opencode/plugin/promise/session"
import type { StorageDomain } from "@opencode/plugin/promise/storage"

import type { HelperCompletion } from "#src/opencode/completion"
import type { ConsolidationDue } from "#src/opencode/consolidation"
import type { CycleEntry, CycleStore } from "#src/opencode/cycle-store"
import type { MemoryDataPaths } from "#src/opencode/paths"
import type { RectificationRun } from "#src/opencode/rectification"
import type { MemorySessionKeeper } from "#src/opencode/session"
import type { UiPort } from "#src/opencode/ui"
import type { ChunkRange, CycleSettings, FailedChunk, MemoryOperationContext, SessionRecord } from "#src/usecases"

export type { TranscriptMessage } from "#src/opencode/session"

export interface ObservationDomain {
  session: Pick<SessionDomain, "context" | "get">
  storage: StorageDomain
}

export interface ObservationDeps {
  paths: MemoryDataPaths
  workingFolder: string
  sessions: MemorySessionKeeper
  completion: HelperCompletion
  ui: UiPort
  domain: ObservationDomain
  compaction: CompactionDue
  consolidation: ConsolidationDue
  rectification: RectificationRun
  store: CycleStore
}

export interface CompactionDue {
  compactWhenDue(
    sessionID: string,
    contextTokens: number | null,
    records: SessionRecord[],
    settings: CycleSettings,
  ): Promise<void>
}

export interface SessionCycle {
  inFlight: ChunkRange[]
  failed: FailedChunk[]
  told: Set<string>
}

export type IdleRelease = () => void

export type ChunkRecords = (sessionID: string) => Promise<SessionRecord[]>

export interface ChunkStore {
  append(sessionID: string, entry: CycleEntry): Promise<void>
}

export interface ChunkDeps {
  completion: HelperCompletion
  store: ChunkStore
  ui: UiPort
  recordsOf: ChunkRecords
}

export interface ChunkRequest {
  sessionID: string
  records: SessionRecord[]
  range: ChunkRange
  settings: CycleSettings
  operation: MemoryOperationContext
  signal: AbortSignal
}

export interface ObservationCycle {
  compaction: CompactionDue
  consolidation: ConsolidationDue
  rectification: RectificationRun
  store: CycleStore
}

export type WriteRun = () => Promise<void>
