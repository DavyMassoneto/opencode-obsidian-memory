import type { SessionDomain, SessionHooks } from "@opencode/plugin/promise/session"
import type { StorageDomain } from "@opencode/plugin/promise/storage"

import type { MemoryDataPaths } from "#src/opencode/paths"
import type { MemorySessionKeeper, TranscriptMessage } from "#src/opencode/session"
import type { UiPort } from "#src/opencode/ui"
import type { SessionRecord } from "#src/usecases"
export type CompactionEvent = SessionHooks["compaction"]

export type RecordsOf = (sessionID: string, messages?: readonly TranscriptMessage[]) => Promise<SessionRecord[]>

export type ObserveBeforeCut = (
  sessionID: string,
  until: string | null,
  signal: AbortSignal,
  messages?: readonly TranscriptMessage[],
) => Promise<string[]>

export interface CompactionWiring {
  records: RecordsOf
  observeBeforeCut: ObserveBeforeCut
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
  records: RecordsOf
  observeBeforeCut: ObserveBeforeCut
}

export interface CompactionCall {
  id: string
  name: string
  input: string
}

export interface CompactionCallResult {
  id: string
  text: string
}

export interface AssistantMessageKind {
  type: "assistant"
}

export type LiveAssistantMessage = Extract<TranscriptMessage, AssistantMessageKind>

export interface BoundaryRecord {
  expected: string | null
  actual: string
  at: string
}

export interface CompactionRefusalFacts {
  reason: string
  problems: string[]
}
