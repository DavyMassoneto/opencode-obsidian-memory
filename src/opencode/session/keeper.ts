import { hostPathPlatform, type MemoryDataPaths } from "#src/opencode/paths"
import {
  type ChatModelReference,
  createMemorySession,
  LoadedMemory,
  type MemoryOperationContext,
  type MemorySession,
  type SemanticSource,
} from "#src/usecases"
import { CYCLE_BRANCH, STALE_SESSION_REASON } from "./constants.ts"
import type { ReadOutcome, ReadRun, RegistrationFlow, SessionEntry } from "./types.ts"

export class MemorySessionKeeper {
  #entries = new Map<string, SessionEntry>()
  #semantic: SemanticSource | null

  constructor(semantic?: SemanticSource) {
    if (semantic) this.#semantic = semantic
    else this.#semantic = null
  }

  start(sessionId: string): SessionEntry {
    this.stop(sessionId)
    const entry: SessionEntry = {
      session: createMemorySession({ sessionId, branchId: null }),
      loaded: new LoadedMemory(),
    }
    this.#entries.set(sessionId, entry)
    return entry
  }

  stop(sessionId: string): void {
    const entry = this.#entries.get(sessionId)
    if (!entry) return
    entry.session.abortPending()
    this.#entries.delete(sessionId)
  }

  stopAll(): void {
    for (const sessionId of [...this.#entries.keys()]) this.stop(sessionId)
  }

  current(sessionId: string): SessionEntry | null {
    const entry = this.#entries.get(sessionId)
    if (!entry) return null
    return entry
  }

  currentOperation(
    sessionId: string,
    paths: MemoryDataPaths,
    workingFolder: string,
    callerSignal: AbortSignal | undefined,
  ): MemoryOperationContext | null {
    const entry = this.current(sessionId)
    if (!entry) return null
    return operationContext(entry.session, paths, workingFolder, callerSignal, this.#semantic)
  }

  registrationFlow(sessionId: string, paths: MemoryDataPaths, workingFolder: string): RegistrationFlow {
    const session = createMemorySession({ sessionId, branchId: null })
    const registration = operationContext(session, paths, workingFolder, undefined, this.#semantic)
    return { session, registration }
  }

  cycleOperation(
    sessionId: string,
    paths: MemoryDataPaths,
    workingFolder: string,
    callerSignal: AbortSignal | undefined,
    cycleModel: ChatModelReference | null,
  ): MemoryOperationContext | null {
    const entry = this.current(sessionId)
    if (!entry) return null
    const main = entry.session
    const stamp = main.stamp()
    let signal = main.signal(stamp)
    if (callerSignal) signal = AbortSignal.any([signal, callerSignal])
    const sibling = main.sibling({ sessionId: stamp.sessionId, branchId: CYCLE_BRANCH })
    const context = operationContext(sibling, paths, workingFolder, undefined, this.#semantic)
    if (cycleModel) context.cycleModel = cycleModel
    return { ...context, signal }
  }

  async readFresh<Outcome extends ReadOutcome>(
    sessionId: string,
    paths: MemoryDataPaths,
    workingFolder: string,
    callerSignal: AbortSignal | undefined,
    run: ReadRun<Outcome>,
  ): Promise<Outcome | null> {
    const first = this.currentOperation(sessionId, paths, workingFolder, callerSignal)
    if (!first) return null
    const result = await run(first)
    if (result.succeeded) return result
    if (result.reason !== STALE_SESSION_REASON) return result
    const second = this.currentOperation(sessionId, paths, workingFolder, callerSignal)
    if (!second) return result
    return run(second)
  }
}

function operationContext(
  session: MemorySession,
  paths: MemoryDataPaths,
  workingFolder: string,
  callerSignal: AbortSignal | undefined,
  semantic: SemanticSource | null,
): MemoryOperationContext {
  const stamp = session.stamp()
  let signal = session.signal(stamp)
  if (callerSignal) signal = AbortSignal.any([signal, callerSignal])
  const context: MemoryOperationContext = {
    configPath: paths.configPath,
    indexPath: paths.indexPath,
    workingFolder,
    platform: hostPathPlatform(process.platform),
    session,
    stamp,
    signal,
  }
  if (semantic) context.semantic = semantic
  return context
}
