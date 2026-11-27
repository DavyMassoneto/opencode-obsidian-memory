import type { SessionDomain } from "@opencode/plugin/promise/session"

import type { Done } from "#src/shared"
import type { LoadedMemory, MemoryOperationContext, MemorySession, RegistrationContext } from "#src/usecases"

export type TranscriptMessage = Awaited<ReturnType<SessionDomain["context"]>>[number]

export interface SessionEntry {
  session: MemorySession
  loaded: LoadedMemory
}

export interface ReadRefusal {
  succeeded: false
  reason: string
}

export type ReadOutcome = Done | ReadRefusal

export type ReadRun<Outcome extends ReadOutcome> = (context: MemoryOperationContext) => Promise<Outcome>

export interface RegistrationFlow {
  session: MemorySession
  registration: RegistrationContext
}
