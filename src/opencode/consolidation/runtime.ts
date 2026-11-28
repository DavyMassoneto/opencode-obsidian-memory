import { jsonDiagnostic } from "#src/opencode/rectification"
import type { NotifyLevel } from "#src/opencode/ui"
import type {
  AppliedWrite,
  ConsolidatedSession,
  CycleSettings,
  ExplicitSave,
  Ledger,
  LedgerObservation,
  MemoryOperationContext,
  SessionRecord,
} from "#src/usecases"
import {
  awaitsVerification,
  consolidatedData,
  consolidateSession,
  ledgerOf,
  nowMs,
  pendingWrittenNotes,
  poolTokens,
  savedNotesIn,
  selectPromotion,
  writtenNote,
} from "#src/usecases"
import {
  CONSOLIDATION_RETRY_MS,
  CONSOLIDATION_SESSION_TITLE,
  CONSOLIDATION_UNEXPECTED,
  CONSOLIDATION_WROTE_NOTHING,
  STATUS_CONSOLIDATING,
} from "./constants.ts"
import { consolidatedNotice, consolidatorFailureNotice, consolidatorStartedNotice } from "./notice.ts"
import type { ConsolidationDeps, Promotion } from "./types.ts"

export function roundSaved(applied: AppliedWrite[], notes: ExplicitSave[]): boolean {
  if (notes.length > 0) return true
  return applied.some((write) => write.status === "applied")
}

function tokensOf(observations: LedgerObservation[]): number {
  let total = 0
  for (const observation of observations) total += observation.tokens
  return total
}

function appliedStatus(applied: AppliedWrite[], reviewed: boolean): string {
  if (applied.length > 0) return "writes"
  if (!reviewed) return "no-material"
  return "model-wrote-nothing"
}

function promotionOf(ledger: Ledger, atPoolTokens: number, poolTargetTokens: number): LedgerObservation[] {
  if (poolTokens(ledger) < atPoolTokens) return []
  const promoted = selectPromotion(ledger, poolTargetTokens)
  if (awaitsVerification(promoted)) return []
  return promoted
}

export class Consolidation {
  #deps: ConsolidationDeps
  #running = new Set<string>()
  #failedAt = new Map<string, number>()
  #told = new Set<string>()

  constructor(deps: ConsolidationDeps) {
    this.#deps = deps
  }

  async start(sessionID: string, settings: CycleSettings, records: SessionRecord[]): Promise<void> {
    if (this.#running.has(sessionID)) return
    if (!this.#retryDue(sessionID)) return
    const ledger = ledgerOf(records)
    const { atPoolTokens, poolTargetTokens } = settings.consolidator
    const promoted = promotionOf(ledger, atPoolTokens, poolTargetTokens)
    if (promoted.length === 0 && ledger.corrections.length === 0) return
    this.#running.add(sessionID)
    await this.#deps.ui.status(sessionID, STATUS_CONSOLIDATING)
    await this.#notify(
      sessionID,
      consolidatorStartedNotice(promoted.length, tokensOf(promoted), ledger.corrections.length),
      "info",
    )
    const promotion: Promotion = { records, ledger, promoted, corrections: ledger.corrections }
    const problems = await this.#quiet(sessionID, promotion, settings)
    this.#running.delete(sessionID)
    await this.#deps.ui.status(sessionID, null)
    if (problems.length === 0) {
      this.#failedAt.delete(sessionID)
      return
    }
    this.#failedAt.set(sessionID, nowMs())
    const notice = consolidatorFailureNotice(problems)
    if (this.#told.has(notice)) return
    this.#told.add(notice)
    await this.#notify(sessionID, notice, "warning")
  }

  #retryDue(sessionID: string): boolean {
    const failedAt = this.#failedAt.get(sessionID)
    if (typeof failedAt !== "number") return true
    return nowMs() - failedAt >= CONSOLIDATION_RETRY_MS
  }

  async #quiet(sessionID: string, promotion: Promotion, settings: CycleSettings): Promise<string[]> {
    try {
      return await this.#attempt(sessionID, promotion, settings)
    } catch (error) {
      if (error instanceof Error) return [error.message]
      return [CONSOLIDATION_UNEXPECTED]
    }
  }

  async #attempt(sessionID: string, promotion: Promotion, settings: CycleSettings): Promise<string[]> {
    const operation = this.#operation(sessionID)
    if (!operation) return [CONSOLIDATION_UNEXPECTED]
    const { ledger, promoted, corrections, records } = promotion
    const ids = promoted.map((observation) => observation.id)
    const batchIds = [...ids, ...corrections.map((observation) => observation.id)]
    const applied: AppliedWrite[] = []
    const task = await this.#deps.completion.open({
      title: CONSOLIDATION_SESSION_TITLE,
      model: settings.consolidator.model,
      parentID: sessionID,
    })
    try {
      const result = await consolidateSession(
        {
          observations: promoted,
          corrections,
          correctionNotes: ledger.correctionNotes,
          journey: ledger.journey,
          workState: ledger.workState,
          saved: savedNotesIn(records, ledger, ids),
          owedNotes: pendingWrittenNotes(records, batchIds),
          onApplied: (write) => applied.push(write),
        },
        operation,
        task.complete,
      )
      if (!result.succeeded) return result.problems
      if (promoted.length > 0 && !roundSaved(applied, result.output.notes)) return [CONSOLIDATION_WROTE_NOTHING]
      await this.#commit(sessionID, promotion, result.output, applied)
      return []
    } finally {
      await task.close()
    }
  }

  async #commit(
    sessionID: string,
    promotion: Promotion,
    consolidated: ConsolidatedSession,
    applied: AppliedWrite[],
  ): Promise<void> {
    const { promoted, corrections } = promotion
    const ledger = ledgerOf(await this.#deps.recordsOf(sessionID))
    const told = [...promoted, ...corrections]
    const written = consolidatedData(
      promoted,
      ledger,
      consolidated.journey,
      told,
      consolidated.notes,
      consolidated.workState,
    )
    if (written.consolidated)
      await this.#deps.store.append(sessionID, { kind: "consolidated", data: written.consolidated })
    if (written.meta) await this.#deps.store.append(sessionID, { kind: "consolidation-meta", data: written.meta })
    const batchIds = told.map((observation) => observation.id)
    for (const write of applied) {
      const note = writtenNote(write)
      if (note)
        await this.#deps.store.append(sessionID, { kind: "note-written", data: { observationIds: batchIds, ...note } })
    }
    const changes = applied.filter((write) => write.status === "applied").length
    await this.#deps.store.append(sessionID, {
      kind: "diagnostic",
      data: jsonDiagnostic("consolidation", appliedStatus(applied, consolidated.reviewed), JSON.stringify(applied)),
    })
    await this.#notify(sessionID, consolidatedNotice(promoted.length, changes), "info")
  }

  #operation(sessionID: string): MemoryOperationContext | null {
    return this.#deps.sessions.cycleOperation(sessionID, this.#deps.paths, this.#deps.workingFolder, undefined, null)
  }

  #notify(sessionID: string, message: string, level: NotifyLevel): Promise<void> {
    return this.#deps.ui.notify(sessionID, message, level)
  }
}
