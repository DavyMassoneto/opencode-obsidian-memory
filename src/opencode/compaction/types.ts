import type { SessionDomain, SessionHooks } from "@opencode/plugin/promise/session"
import type { StorageDomain } from "@opencode/plugin/promise/storage"

import type { MemoryDataPaths } from "#src/opencode/paths"
import type { MemorySessionKeeper } from "#src/opencode/session"
import type { UiPort } from "#src/opencode/ui"
import type { SessionRecord } from "#src/usecases"
export type CompactionEvent = SessionHooks["compaction"]

export type RecordsOf = (sessionID: string) => Promise<SessionRecord[]>

export type ObserveBeforeCut = (sessionID: string, until: string, signal: AbortSignal) => Promise<string[]>

export type KeepTokens = () => Promise<number>

export interface CompactionWiring {
  records: RecordsOf
  observeBeforeCut: ObserveBeforeCut
  keepTokens: KeepTokens
}

export interface CompactionDomain {
  session: Pick<SessionDomain, "context" | "compact">
  storage: StorageDomain
}

export interface CompactionDeps {
  paths: MemoryDataPaths
  workingFolder: string
  sessions: MemorySessionKeeper
  ui: UiPort
  domain: CompactionDomain
  keepTokens: KeepTokens
  records: RecordsOf
  observeBeforeCut: ObserveBeforeCut
}

export interface BoundaryRecord {
  expected: string | null
  actual: string
  at: string
}

export interface CompactionRefusalFacts {
  reason: string
  problems: string[]
}
