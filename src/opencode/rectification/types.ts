import type { HelperCompletion } from "#src/opencode/completion"
import type { CycleStore } from "#src/opencode/cycle-store"
import type { MemoryDataPaths } from "#src/opencode/paths"
import type { MemorySessionKeeper } from "#src/opencode/session"
import type { UiPort } from "#src/opencode/ui"
import type { CompletionPort, CycleSettings, MemoryOperationContext, SessionRecord } from "#src/usecases"

export type RectificationRecords = (sessionID: string) => Promise<SessionRecord[]>

export type RectificationWork = (context: MemoryOperationContext, complete: CompletionPort) => Promise<string[]>

export interface RectificationJob {
  recordId: string | null
  work: RectificationWork
}

export interface RectificationDeps {
  paths: MemoryDataPaths
  workingFolder: string
  sessions: MemorySessionKeeper
  completion: HelperCompletion
  store: CycleStore
  ui: UiPort
  recordsOf: RectificationRecords
}

export interface RectificationRun {
  run(sessionID: string, settings: CycleSettings): Promise<readonly string[]>
}

export interface ReplyRecorder {
  status: string
  text: string
}
