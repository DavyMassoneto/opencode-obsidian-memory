import type { Context } from "@opencode/plugin/promise/plugin"

import { helperCompletion } from "#src/opencode/completion"
import type { CycleStore } from "#src/opencode/cycle-store"
import type { UiPort } from "#src/opencode/ui"
import type { ToolWiring } from "#src/opencode/wiring"
import { Consolidation } from "./runtime.ts"
import type { ConsolidationRecords } from "./types.ts"

export function startConsolidation(
  context: Context,
  wiring: ToolWiring,
  ui: UiPort,
  store: CycleStore,
  recordsOf: ConsolidationRecords,
): Consolidation {
  return new Consolidation({
    paths: wiring.paths,
    workingFolder: wiring.workingFolder,
    sessions: wiring.sessions,
    completion: helperCompletion({ session: context.session }),
    store,
    ui,
    recordsOf,
  })
}
