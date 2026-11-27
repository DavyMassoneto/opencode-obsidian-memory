import type { Context } from "@opencode/plugin/promise/plugin"
import type { Registration } from "@opencode/plugin/promise/registration"

import type { CompactionRuntime, ObserveBeforeCut, RecordsOf } from "#src/opencode/compaction"
import { startCompaction, watchCompaction } from "#src/opencode/compaction"
import { startConsolidation } from "#src/opencode/consolidation"
import { CycleStore } from "#src/opencode/cycle-store"
import type { ObservationRuntime } from "#src/opencode/observation"
import { startObservation } from "#src/opencode/observation"
import { compactionConfigPaths } from "#src/opencode/opencode-config"
import { startRectification } from "#src/opencode/rectification"
import type { MemoryUi } from "#src/opencode/ui"
import type { ToolWiring } from "#src/opencode/wiring"
import type { CompactionSetting } from "#src/usecases"
import { resolveCompactionSettings } from "#src/usecases"
import type { StartedCycle } from "./types.ts"

export type { StartedCycle } from "./types.ts"

export async function startCycle(
  context: Context,
  wiring: ToolWiring,
  ui: MemoryUi,
  home: string,
): Promise<StartedCycle> {
  const store = new CycleStore(context.storage)
  let records: RecordsOf = async () => []
  let observe: ObserveBeforeCut = async () => []
  const compaction = startCompaction(context, wiring, ui, {
    records: (sessionID) => records(sessionID),
    observeBeforeCut: (sessionID, until, signal) => observe(sessionID, until, signal),
    keepTokens: () => keepTokensOf(wiring.workingFolder, home),
  })
  const consolidation = startConsolidation(context, wiring, ui.port, store, (sessionID) => records(sessionID))
  const rectification = startRectification(context, wiring, ui.port, store, (sessionID) => records(sessionID))
  const observation = startObservation(context, wiring, ui, { compaction, consolidation, rectification, store })
  records = (sessionID) => observation.recordsOf(sessionID)
  observe = (sessionID, until, signal) => observation.observeBeforeCut(sessionID, until, signal)
  const registration = await context.session.hook("compaction", (event) => compaction.summarize(event))
  void watchCompaction(context.event, compaction)
  return { observation, stop: () => stopCycle(compaction, observation, registration) }
}

async function keepTokensOf(workingFolder: string, home: string): Promise<number> {
  const resolution = await resolveCompactionSettings({ paths: compactionConfigPaths(workingFolder, home) })
  const setting: CompactionSetting = resolution.setting
  return setting.keepTokens
}

async function stopCycle(
  compaction: CompactionRuntime,
  observation: ObservationRuntime,
  registration: Registration,
): Promise<void> {
  observation.stop()
  compaction.stop()
  await registration.dispose()
}
