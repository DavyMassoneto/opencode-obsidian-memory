import {
  compactionObservations,
  ledgerOf,
  renderCompactionSummary,
  renderMemoryMap,
  retainedConsolidated,
  type SessionRecord,
} from "#src/services"
import { loadMemoryMap } from "#src/usecases/load-memory-map"
import { cycleSettings } from "#src/usecases/observe-session"
import type { MemoryOperationContext } from "#src/usecases/operation-context"
import { BOUNDARY_MISSING, NOT_OBSERVED } from "./constants.ts"
import type { CompactSessionRequest, CompactSessionResult } from "./types.ts"

function boundaryIndexOf(records: SessionRecord[], keepID: string | null): number {
  if (!keepID) return records.length
  return records.findIndex((record) => record.id === keepID)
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
  const observations = compactionObservations(ledger, boundary)
  if (observations.length === 0) return { succeeded: false, reason: "not-observed", problems: [NOT_OBSERVED] }
  let map = ""
  if (settings.output.vaultConfigured) {
    const vaults = await loadMemoryMap(context)
    if (vaults.succeeded) map = renderMemoryMap(vaults.output, settings.output.compaction.mapTokens)
    else if (vaults.reason !== "invalid-config") return vaults
  }
  const summary = renderCompactionSummary({
    journey: ledger.journey,
    workState: ledger.workState,
    map,
    retained: retainedConsolidated(ledger, boundary),
    observations,
    corrections: ledger.corrections,
  })
  return { succeeded: true, output: { summary } }
}
