import type {
  CompletionPort,
  CycleSettings,
  MemoryOperationContext,
  ObservationsRectified,
  SessionRecord,
} from "#src/usecases"
import {
  attributionChecks,
  CHARS_PER_TOKEN,
  exhaustedRectifications,
  extractUserWords,
  nowMs,
  repairAttribution,
  repairChecks,
  userWordsChecks,
  verifyAttribution,
  wholeUserWords,
} from "#src/usecases"
import {
  RECTIFICATION_FAILED,
  RECTIFICATION_RETRY_NOTICE,
  RECTIFICATION_SESSION_TITLE,
  RECTIFICATION_UNEXPECTED,
} from "./constants.ts"
import { jsonDiagnostic, looksLikeParseFailure } from "./diagnostics.ts"
import { rectificationOutcomeNotice, uncheckedNotice } from "./notice.ts"
import type { RectificationDeps, RectificationJob, ReplyRecorder } from "./types.ts"

function recordingCompletion(complete: CompletionPort, recorder: ReplyRecorder): CompletionPort {
  return async (request) => {
    const reply = await complete(request)
    recorder.status = reply.status
    if (reply.status === "completed") recorder.text = reply.text
    return reply
  }
}

export class Rectification {
  #deps: RectificationDeps
  #running = new Map<string, Promise<readonly string[]>>()
  #failedAt = new Map<string, number>()
  #told = new Set<string>()

  constructor(deps: RectificationDeps) {
    this.#deps = deps
  }

  run(sessionID: string, settings: CycleSettings): Promise<readonly string[]> {
    const running = this.#running.get(sessionID)
    if (running) return running
    if (!this.#retryDue(sessionID)) return Promise.resolve([])
    const started = this.#verifyAll(sessionID, settings).finally(() => {
      if (this.#running.get(sessionID) === started) this.#running.delete(sessionID)
    })
    this.#running.set(sessionID, started)
    return started
  }

  async #verifyAll(sessionID: string, settings: CycleSettings): Promise<readonly string[]> {
    for (;;) {
      const jobs = await this.#pending(sessionID, settings)
      if (jobs.length === 0) return []
      if (!(await this.#verify(sessionID, jobs, settings))) return []
    }
  }

  #retryDue(sessionID: string): boolean {
    const failedAt = this.#failedAt.get(sessionID)
    if (typeof failedAt !== "number") return true
    return nowMs() - failedAt >= 60_000
  }

  async #pending(sessionID: string, settings: CycleSettings): Promise<RectificationJob[]> {
    const records = await this.#deps.recordsOf(sessionID)
    for (const closed of exhaustedRectifications(records)) {
      await this.#append(sessionID, closed)
      await this.#deps.ui.notify(sessionID, uncheckedNotice(closed.observations.length), "warning")
    }
    for (const words of wholeUserWords(records)) {
      await this.#deps.store.append(sessionID, { kind: "user-words", data: words })
    }
    const maxChars = settings.observer.chunkTokens * CHARS_PER_TOKEN
    const checks = attributionChecks(await this.#deps.recordsOf(sessionID), maxChars)
    const words = this.#userWordsJobs(sessionID, await this.#deps.recordsOf(sessionID))
    if (checks.length > 0) {
      const verifications: RectificationJob[] = checks.map((check) => ({
        recordId: check.recordId,
        work: async (context, complete) =>
          this.#rectified(sessionID, await verifyAttribution({ check }, context, complete)),
      }))
      return [...verifications, ...words]
    }
    return [...(await this.#repairJobs(sessionID, records)), ...words]
  }

  #userWordsJobs(sessionID: string, records: SessionRecord[]): RectificationJob[] {
    return userWordsChecks(records).map((check) => ({
      recordId: check.entryId,
      work: async (context, complete) => {
        const words = await extractUserWords(check, context, complete)
        if (!words.succeeded) return words.problems
        await this.#deps.store.append(sessionID, { kind: "user-words", data: words.output })
        return []
      },
    }))
  }

  async #repairJobs(sessionID: string, records: SessionRecord[]): Promise<RectificationJob[]> {
    const repairs = repairChecks(records)
    return repairs.map((repair) => ({
      recordId: null,
      work: async (context, complete) =>
        this.#rectified(sessionID, await repairAttribution({ records, ...repair }, context, complete)),
    }))
  }

  async #rectified(sessionID: string, result: Awaited<ReturnType<typeof verifyAttribution>>): Promise<string[]> {
    if (!result.succeeded) return result.problems
    await this.#append(sessionID, result.output)
    return []
  }

  async #verify(sessionID: string, jobs: RectificationJob[], settings: CycleSettings): Promise<boolean> {
    const problems: string[] = []
    const { concurrency } = settings.observer
    for (let start = 0; start < jobs.length && problems.length === 0; start += concurrency) {
      const batch = jobs.slice(start, start + concurrency)
      const task = await this.#deps.completion.open({
        title: RECTIFICATION_SESSION_TITLE,
        model: settings.observer.model,
        parentID: sessionID,
      })
      try {
        const recorder: ReplyRecorder = { status: "completed", text: "" }
        const complete = recordingCompletion(task.complete, recorder)
        const results = await Promise.all(batch.map((job) => this.#attempt(sessionID, job, complete)))
        for (const found of results) {
          if (!looksLikeParseFailure(found)) continue
          await this.#deps.store.append(sessionID, {
            kind: "diagnostic",
            data: jsonDiagnostic("attribution", recorder.status, recorder.text),
          })
          break
        }
        problems.push(...results.flat())
      } finally {
        await task.close()
      }
    }
    if (problems.length === 0) {
      this.#failedAt.delete(sessionID)
      return true
    }
    this.#failedAt.set(sessionID, nowMs())
    const notice = `${RECTIFICATION_FAILED} ${problems.join("; ")}. ${RECTIFICATION_RETRY_NOTICE}`
    if (this.#told.has(notice)) return false
    this.#told.add(notice)
    await this.#deps.ui.notify(sessionID, notice, "warning")
    return false
  }

  async #attempt(
    sessionID: string,
    job: RectificationJob,
    complete: Parameters<RectificationJob["work"]>[1],
  ): Promise<string[]> {
    const problems = await this.#worked(sessionID, job, complete)
    if (problems.length === 0 || typeof job.recordId !== "string") return problems
    await this.#deps.store.append(sessionID, {
      kind: "rectify-failed",
      data: { recordId: job.recordId, problem: problems.join("; ") },
    })
    return problems
  }

  async #worked(
    sessionID: string,
    job: RectificationJob,
    complete: Parameters<RectificationJob["work"]>[1],
  ): Promise<string[]> {
    try {
      const operation = this.#operation(sessionID)
      if (!operation) return [RECTIFICATION_UNEXPECTED]
      return await job.work(operation, complete)
    } catch (error) {
      if (error instanceof Error) return [error.message]
      return [RECTIFICATION_UNEXPECTED]
    }
  }

  async #append(sessionID: string, data: ObservationsRectified): Promise<void> {
    await this.#deps.store.append(sessionID, { kind: "rectified", data })
    const notice = rectificationOutcomeNotice(data.observations)
    if (notice.length > 0) await this.#deps.ui.notify(sessionID, notice, "info")
  }

  #operation(sessionID: string): MemoryOperationContext | null {
    return this.#deps.sessions.cycleOperation(sessionID, this.#deps.paths, this.#deps.workingFolder, undefined, null)
  }
}
