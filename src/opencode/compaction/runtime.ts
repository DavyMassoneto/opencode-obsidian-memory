import type { NotifyLevel } from "#src/opencode/ui"
import type { CheckpointState, CycleSettings, MemoryOperationContext, SessionRecord } from "#src/usecases"
import {
  COMPACTION_DETAILS_TYPE,
  compactionDue,
  compactionRetryDue,
  compactSession,
  localTimestamp,
  nowMs,
  rawTokensSinceLastCompaction,
} from "#src/usecases"
import { saveCheckpoint } from "./checkpoint-store.ts"
import {
  COMPACTION_DONE,
  COMPACTION_FAILED,
  COMPACTION_FALLBACK,
  COMPACTION_MISMATCH,
  COMPACTION_NOT_DONE,
  COMPACTION_STARTED,
} from "./constants.ts"
import { snapshotCoveredThrough, snapshotMatches } from "./snapshot.ts"
import { BoundaryStore } from "./store.ts"
import type { CompactionDeps, CompactionEvent, CompactionRefusalFacts } from "./types.ts"

function refusalNotice(result: CompactionRefusalFacts): string {
  if (result.reason === "not-observed") return COMPACTION_FALLBACK
  return `${COMPACTION_NOT_DONE} ${result.problems.join("; ")}`
}

function compactionResult(
  summary: string,
  coveredThrough: string | null,
  checkpoint: CheckpointState | undefined,
): NonNullable<CompactionEvent["result"]> {
  if (typeof coveredThrough !== "string") {
    if (checkpoint) return { summary, metadata: { type: COMPACTION_DETAILS_TYPE, checkpoint } }
    return { summary, metadata: { type: COMPACTION_DETAILS_TYPE } }
  }
  if (checkpoint) return { summary, metadata: { type: COMPACTION_DETAILS_TYPE, coveredThrough, checkpoint } }
  return { summary, metadata: { type: COMPACTION_DETAILS_TYPE, coveredThrough } }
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

  ended(
    sessionID: string,
    keepID: string | undefined,
    boundary: string | undefined,
    coveredThrough: string | undefined,
  ): void {
    this.#compacting.delete(sessionID)
    if (typeof keepID !== "string") return
    if (typeof boundary === "string") {
      void this.#confirm(sessionID, boundary, keepID)
      return
    }
    if (typeof coveredThrough === "string") void this.#notify(sessionID, COMPACTION_DONE, "info")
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
    if (!snapshotMatches(event.messages, messages)) return
    const problems = await this.#deps.observeBeforeCut(sessionID, null, this.#controller.signal, messages)
    if (problems.length > 0) return
    if (this.#controller.signal.aborted) return
    const operation = this.#operation(sessionID)
    if (!operation) return
    const records = await this.#deps.records(sessionID, messages)
    const result = await compactSession({ records, keepID: null }, operation)
    if (!result.succeeded) {
      this.#failedAt.set(sessionID, rawTokensSinceLastCompaction(records))
      await this.#quiet(sessionID, refusalNotice(result))
      return
    }
    if (result.output.fallback) return
    this.#failedAt.delete(sessionID)
    const coveredThrough = snapshotCoveredThrough(event.messages)
    const { summary, checkpoint } = result.output
    if (checkpoint) await saveCheckpoint(this.#deps.domain.storage, sessionID, summary, checkpoint)
    event.result = compactionResult(summary, coveredThrough, checkpoint)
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
