import type { Context } from "@opencode/plugin/promise/plugin"

import { helperCompletion } from "#src/opencode/completion"
import type { MemoryUi } from "#src/opencode/ui"
import type { ToolWiring } from "#src/opencode/wiring"
import { ObservationRuntime } from "./runtime.ts"
import type { ObservationCycle } from "./types.ts"
import { watchConversations } from "./watch.ts"

export function startObservation(
  context: Context,
  wiring: ToolWiring,
  ui: MemoryUi,
  cycle: ObservationCycle,
): ObservationRuntime {
  const runtime = new ObservationRuntime({
    paths: wiring.paths,
    workingFolder: wiring.workingFolder,
    sessions: wiring.sessions,
    completion: helperCompletion({ session: context.session }),
    ui: ui.port,
    domain: { session: context.session, storage: context.storage },
    compaction: cycle.compaction,
    consolidation: cycle.consolidation,
    rectification: cycle.rectification,
    store: cycle.store,
  })
  void watchConversations(context.event, runtime)
  return runtime
}
