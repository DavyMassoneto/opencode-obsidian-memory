import { savedCheckpoint } from "#src/opencode/compaction"
import type { CycleStore } from "#src/opencode/cycle-store"
import type {
  ChatModelReference,
  ChunkRange,
  CycleSettings,
  CycleSettingsResult,
  MemoryOperationContext,
  SessionRecord,
} from "#src/usecases"
import { cycleSettings, ledgerOf, nowMs, planObserverChunks } from "#src/usecases"
import { runChunk } from "./chunk.ts"
import { OBSERVER_UNEXPECTED } from "./constants.ts"
import { IdleWaiters } from "./idle.ts"
import { notify, observerFailureNotice, observerStartedNotice, quietly, showStatus } from "./notice.ts"
import { recordsOf } from "./records.ts"
import type { ObservationDeps, SessionCycle, TranscriptMessage } from "./types.ts"

export class ObservationRuntime {
  #deps: ObservationDeps
  #store: CycleStore
  #controller = new AbortController()
  #states = new Map<string, SessionCycle>()
  #promptTokens = new Map<string, number>()
  #idle = new IdleWaiters()

  constructor(deps: ObservationDeps) {
    this.#deps = deps
    this.#store = deps.store
  }

  get signal(): AbortSignal {
    return this.#controller.signal
  }

  stop(): void {
    this.#controller.abort()
  }

  tick(sessionID: string, promptTokens: number | null): void {
    if (typeof promptTokens === "number") this.#promptTokens.set(sessionID, promptTokens)
    void quietly(this.#tick(sessionID))
  }
  async recordsOf(sessionID: string, frozen?: readonly TranscriptMessage[]): Promise<SessionRecord[]> {
    let messages = frozen
    if (!messages) messages = await this.#deps.domain.session.context({ sessionID })
    const checkpoint = await savedCheckpoint(this.#deps.domain.storage, sessionID, messages[0])
    return recordsOf(messages, await this.#store.records(sessionID), checkpoint)
  }

  async #tick(sessionID: string): Promise<readonly string[]> {
    const settings = await this.#settings(sessionID)
    if (!settings) return []
    const records = await this.recordsOf(sessionID)
    const plan = this.#plan(sessionID, records, settings, [], null, false)
    if (plan.length > 0) {
      for (const range of plan) void quietly(this.#run(sessionID, records, range, settings, this.#controller.signal))
      await notify(this.#deps.ui, sessionID, observerStartedNotice(plan.length), "info")
    }
    const knownTokens = this.#promptTokens.get(sessionID)
    let contextTokens: number | null = null
    if (typeof knownTokens === "number") contextTokens = knownTokens
    await this.#deps.compaction.compactWhenDue(sessionID, contextTokens, records, settings)
    await this.#deps.consolidation.start(sessionID, settings, records)
    return []
  }

  async observeBeforeCut(
    sessionID: string,
    until: string | null,
    signal: AbortSignal,
    frozen?: readonly TranscriptMessage[],
  ): Promise<string[]> {
    const settings = await this.#settings(sessionID)
    if (!settings) return []
    const attempted: string[] = []
    const problems: string[] = []
    await this.#idle.whenIdle(sessionID, this.#stateOf(sessionID).inFlight.length, signal)
    while (!this.#controller.signal.aborted && !signal.aborted) {
      const records = await this.recordsOf(sessionID, frozen)
      const plan = this.#plan(sessionID, records, settings, attempted, until, typeof until !== "string")
      if (plan.length === 0) {
        if (this.#stateOf(sessionID).inFlight.length === 0) return problems
        await this.#idle.whenIdle(sessionID, this.#stateOf(sessionID).inFlight.length, signal)
        continue
      }
      const runs: Promise<string[]>[] = []
      for (const range of plan) {
        attempted.push(range.fromId)
        runs.push(this.#run(sessionID, records, range, settings, signal))
      }
      await notify(this.#deps.ui, sessionID, observerStartedNotice(plan.length), "info")
      for (const found of await Promise.all(runs)) problems.push(...found)
      await this.#idle.whenIdle(sessionID, this.#stateOf(sessionID).inFlight.length, signal)
    }
    return problems
  }

  #plan(
    sessionID: string,
    records: SessionRecord[],
    settings: CycleSettings,
    attempted: string[],
    until: string | null,
    drainAll: boolean,
  ): ChunkRange[] {
    const state = this.#stateOf(sessionID)
    return planObserverChunks({
      records,
      ledger: ledgerOf(records),
      inFlight: state.inFlight,
      failed: state.failed,
      attempted,
      chunkTokens: settings.observer.chunkTokens,
      concurrency: settings.observer.concurrency,
      nowMs: nowMs(),
      until,
      drainAll,
    })
  }

  #run(
    sessionID: string,
    records: SessionRecord[],
    range: ChunkRange,
    settings: CycleSettings,
    signal: AbortSignal,
  ): Promise<string[]> {
    this.#stateOf(sessionID).inFlight.push(range)
    void showStatus(this.#deps.ui, sessionID, this.#stateOf(sessionID).inFlight.length)
    return this.#observe(sessionID, records, range, settings, AbortSignal.any([this.#controller.signal, signal]))
  }

  async #observe(
    sessionID: string,
    records: SessionRecord[],
    range: ChunkRange,
    settings: CycleSettings,
    signal: AbortSignal,
  ): Promise<string[]> {
    const state = this.#stateOf(sessionID)
    const problems = await this.#attempt(sessionID, records, range, settings, signal)
    if (problems.length > 0) await this.#reportFailure(sessionID, state, range, problems)
    if (problems.length === 0) void quietly(this.#deps.rectification.run(sessionID, settings))
    const index = state.inFlight.indexOf(range)
    if (index >= 0) state.inFlight.splice(index, 1)
    await showStatus(this.#deps.ui, sessionID, state.inFlight.length)
    this.#idle.releaseAll(sessionID)
    return problems
  }
  async #attempt(
    sessionID: string,
    records: SessionRecord[],
    range: ChunkRange,
    settings: CycleSettings,
    signal: AbortSignal,
  ): Promise<string[]> {
    try {
      const operation = this.#operation(sessionID, null, signal)
      if (!operation) return [OBSERVER_UNEXPECTED]
      const deps = { completion: this.#deps.completion, store: this.#store, ui: this.#deps.ui }
      return await runChunk(deps, { sessionID, records, range, settings, operation, signal })
    } catch (error) {
      if (error instanceof Error) return [error.message]
      return [OBSERVER_UNEXPECTED]
    }
  }
  async #reportFailure(sessionID: string, state: SessionCycle, range: ChunkRange, problems: string[]): Promise<void> {
    state.failed = state.failed.filter((failure) => failure.fromId !== range.fromId)
    state.failed.push({ fromId: range.fromId, failedAtMs: nowMs() })
    const notice = observerFailureNotice(problems)
    if (state.told.has(notice)) return
    state.told.add(notice)
    await notify(this.#deps.ui, sessionID, notice, "warning")
  }

  async #settings(sessionID: string): Promise<CycleSettings | null> {
    const first = await this.#settingsWith(sessionID, null)
    if (!first) return null
    if (first.succeeded && first.output.vaultConfigured) return first.output
    if (first.succeeded) return null
    if (first.reason !== "not-configured") return null
    const session = await this.#deps.domain.session.get({ sessionID })
    if (!session.model) return null
    const model = { provider: session.model.providerID, id: session.model.id }
    const second = await this.#settingsWith(sessionID, model)
    if (!second?.succeeded) return null
    return second.output
  }

  async #settingsWith(sessionID: string, cycleModel: ChatModelReference | null): Promise<CycleSettingsResult | null> {
    const operation = this.#operation(sessionID, cycleModel, this.#controller.signal)
    if (!operation) return null
    return cycleSettings(operation)
  }

  #operation(
    sessionID: string,
    cycleModel: ChatModelReference | null,
    signal: AbortSignal,
  ): MemoryOperationContext | null {
    return this.#deps.sessions.cycleOperation(sessionID, this.#deps.paths, this.#deps.workingFolder, signal, cycleModel)
  }

  #stateOf(sessionID: string): SessionCycle {
    const known = this.#states.get(sessionID)
    if (known) return known
    const fresh: SessionCycle = { inFlight: [], failed: [], told: new Set<string>() }
    this.#states.set(sessionID, fresh)
    return fresh
  }
}
