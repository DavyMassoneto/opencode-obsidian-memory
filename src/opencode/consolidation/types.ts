import type { HelperCompletion } from "#src/opencode/completion"
import type { CycleStore } from "#src/opencode/cycle-store"
import type { MemoryDataPaths } from "#src/opencode/paths"
import type { MemorySessionKeeper } from "#src/opencode/session"
import type { UiPort } from "#src/opencode/ui"
import type { CycleSettings, Ledger, LedgerObservation, SessionRecord } from "#src/usecases"

export type ConsolidationRecords = (sessionID: string) => Promise<SessionRecord[]>

export interface Promotion {
  records: SessionRecord[]
  ledger: Ledger
  promoted: LedgerObservation[]
  corrections: LedgerObservation[]
}

export interface ConsolidationDeps {
  paths: MemoryDataPaths
  workingFolder: string
  sessions: MemorySessionKeeper
  completion: HelperCompletion
  store: CycleStore
  ui: UiPort
  recordsOf: ConsolidationRecords
}

export interface ConsolidationDue {
  start(sessionID: string, settings: CycleSettings, records: SessionRecord[]): Promise<void>
}
