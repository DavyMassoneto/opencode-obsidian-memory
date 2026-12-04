import {
  checkpointAdjustmentOf,
  checkpointStateOf,
  compactionObservations,
  type Ledger,
  type LedgerObservation,
  ledgerOf,
  renderCompactionSummary,
  renderMemoryMap,
  retainedConsolidated,
  type SessionRecord,
  summaryNeedsFallback,
  uncoveredSpans,
} from "#src/services"
import { loadMemoryMap } from "#src/usecases/load-memory-map"
import { cycleSettings } from "#src/usecases/observe-session"
import type { MemoryOperationContext } from "#src/usecases/operation-context"
import { BOUNDARY_MISSING, COVERAGE_INCOMPLETE, NOT_OBSERVED } from "./constants.ts"
import type { CompactSessionRequest, CompactSessionResult } from "./types.ts"

function boundaryIndexOf(records: SessionRecord[], keepID: string | null): number {
  if (!keepID) return records.length
  return records.findIndex((record) => record.id === keepID)
}

function hasGap(records: SessionRecord[], ledger: Ledger, boundary: number): boolean {
  return uncoveredSpans(records, ledger, [], boundary).some((span) => span.from < boundary)
}

function nothingToReport(
  ledger: Ledger,
  observations: readonly LedgerObservation[],
  retained: readonly LedgerObservation[],
): boolean {
  return (
    observations.length === 0 &&
    retained.length === 0 &&
    ledger.journey.trim().length === 0 &&
    ledger.workState.length === 0 &&
    ledger.corrections.length === 0
  )
}

export async function compactSession(
  request: CompactSessionRequest,
  context: MemoryOperationContext,
): Promise<CompactSessionResult> {
  const settings = await cycleSettings(context)
  if (!settings.succeeded) return settings
  const boundary = boundaryIndexOf(request.records, request.keepID)
  if (boundary < 0) return { succeeded: false, reason: "boundary-missing", problems: [BOUNDARY_MISSING] }
  const ledger = ledgerOf(request.records)
  if (hasGap(request.records, ledger, boundary)) {
    return { succeeded: false, reason: "not-observed", problems: [COVERAGE_INCOMPLETE] }
  }
  const adjusted = checkpointAdjustmentOf(compactionObservations(ledger, boundary), request.records, boundary)
  const observations = adjusted[0]
  const retained = retainedConsolidated(ledger, boundary)
  if (nothingToReport(ledger, observations, retained)) {
    return { succeeded: false, reason: "not-observed", problems: [NOT_OBSERVED] }
  }
  let map = ""
  if (settings.output.vaultConfigured) {
    const vaults = await loadMemoryMap(context)
    if (vaults.succeeded) map = renderMemoryMap(vaults.output, settings.output.compaction.mapTokens)
    else if (vaults.reason !== "invalid-config") return vaults
  }
  const parts = {
    journey: ledger.journey,
    workState: ledger.workState,
    map,
    retained,
    observations,
    corrections: ledger.corrections,
  }
  const summary = renderCompactionSummary(parts)
  const fullyRead = { ...ledger, ranges: ledger.ranges.filter((range) => range.allPagesRead) }
  const fallback = hasGap(request.records, fullyRead, boundary) || summaryNeedsFallback(parts) || adjusted[1]
  const checkpoint = checkpointStateOf(observations)
  if (checkpoint.objectives.length === 0) return { succeeded: true, output: { summary, fallback } }
  return { succeeded: true, output: { summary, fallback, checkpoint } }
}
