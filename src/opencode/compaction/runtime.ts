import type { NotifyLevel } from "#src/opencode/ui"
import type { CycleSettings, MemoryOperationContext, SessionRecord } from "#src/usecases"
import {
  COMPACTION_DETAILS_TYPE,
  compactionDue,
  compactionRetryDue,
  compactSession,
  keptMessageId,
  localTimestamp,
  nowMs,
  rawTokensSinceLastCompaction,
} from "#src/usecases"
import {
  COMPACTION_DONE,
  COMPACTION_FAILED,
  COMPACTION_FALLBACK,
  COMPACTION_MISMATCH,
  COMPACTION_NOT_DONE,
  COMPACTION_STARTED,
} from "./constants.ts"
import { BoundaryStore } from "./store.ts"
import type { CompactionDeps, CompactionEvent, CompactionRefusalFacts } from "./types.ts"
import { previousKeptRecentOf, windowEntriesOf } from "./window.ts"

function refusalNotice(result: CompactionRefusalFacts): string {
  if (result.reason === "not-observed") return COMPACTION_FALLBACK
  return `${COMPACTION_NOT_DONE} ${result.problems.join("; ")}`
}

export class CompactionRuntime {
  #deps: CompactionDeps
  #store: BoundaryStore
  #controller = new AbortController()
  #compacting = new Set<string>()
  #failedAt = new Map<string, number>()

  constructor(deps: CompactionDeps) {
    this.#deps = deps
    this.#store = new BoundaryStore(deps.domain.storage)
  }

  get signal(): AbortSignal {
    return this.#controller.signal
  }

  stop(): void {
    this.#controller.abort()
  }

  async summarize(event: CompactionEvent): Promise<void> {
    try {
      await this.#build(event)
    } catch (error) {
      if (error instanceof Error) await this.#quiet(event.sessionID, `${COMPACTION_FAILED} ${error.message}`)
      else await this.#quiet(event.sessionID, COMPACTION_FAILED)
    }
  }

  ended(sessionID: string, keepID: string | undefined, boundary: string | undefined): void {
    this.#compacting.delete(sessionID)
    if (typeof keepID !== "string") return
    if (typeof boundary !== "string") return
    void this.#confirm(sessionID, boundary, keepID)
  }

  failed(sessionID: string): void {
    this.#compacting.delete(sessionID)
  }

  async compactWhenDue(
    sessionID: string,
    contextTokens: number | null,
    records: SessionRecord[],
    settings: CycleSettings,
  ): Promise<void> {
    if (this.#compacting.has(sessionID)) return
    if (!records.some((record) => record.kind === "observations")) return
    const { chunkTokens } = settings.observer
    const raw = rawTokensSinceLastCompaction(records)
    const failedAt = this.#failedAt.get(sessionID)
    if (typeof failedAt === "number" && !compactionRetryDue(failedAt, raw, chunkTokens)) return
    const due = compactionDue({
      contextTokens,
      records,
      atContextTokens: settings.compaction.atContextTokens,
      chunkTokens,
    })
    if (!due) return
    this.#compacting.add(sessionID)
    await this.#notify(sessionID, COMPACTION_STARTED, "info")
    try {
      await this.#deps.domain.session.compact({ sessionID })
    } catch (error) {
      this.#compacting.delete(sessionID)
      if (error instanceof Error) await this.#quiet(sessionID, `${COMPACTION_NOT_DONE} ${error.message}`)
    }
  }

  async #build(event: CompactionEvent): Promise<void> {
    const sessionID = event.sessionID
    const messages = await this.#deps.domain.session.context({ sessionID })
    const keepTokens = await this.#deps.keepTokens()
    const keepID = keptMessageId(windowEntriesOf(messages), keepTokens, previousKeptRecentOf(messages))
    if (typeof keepID === "string") {
      const problems = await this.#deps.observeBeforeCut(sessionID, keepID, this.#controller.signal)
      if (problems.length > 0) return
    }
    const operation = this.#operation(sessionID)
    if (!operation) return
    const records = await this.#deps.records(sessionID)
    const result = await compactSession({ records, keepID }, operation)
    if (!result.succeeded) {
      this.#failedAt.set(sessionID, rawTokensSinceLastCompaction(records))
      await this.#quiet(sessionID, refusalNotice(result))
      return
    }
    this.#failedAt.delete(sessionID)
    event.result = {
      summary: result.output.summary,
      metadata: { type: COMPACTION_DETAILS_TYPE, boundary: keepID },
    }
  }

  async #confirm(sessionID: string, expected: string, actual: string): Promise<void> {
    if (expected === actual) {
      await this.#notify(sessionID, COMPACTION_DONE, "info")
      return
    }
    await this.#store.append(sessionID, { expected, actual, at: localTimestamp(nowMs()) })
    await this.#notify(sessionID, COMPACTION_MISMATCH, "warning")
  }

  #operation(sessionID: string): MemoryOperationContext | null {
    return this.#deps.sessions.cycleOperation(sessionID, this.#deps.paths, this.#deps.workingFolder, undefined, null)
  }

  async #quiet(sessionID: string, message: string): Promise<void> {
    try {
      await this.#notify(sessionID, message, "warning")
    } catch {
      return
    }
  }

  #notify(sessionID: string, message: string, level: NotifyLevel): Promise<void> {
    return this.#deps.ui.notify(sessionID, message, level)
  }
}
