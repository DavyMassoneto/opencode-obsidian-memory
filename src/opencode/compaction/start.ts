import type { Context } from "@opencode/plugin/promise/plugin"

import type { MemoryUi } from "#src/opencode/ui"
import type { ToolWiring } from "#src/opencode/wiring"
import { CompactionRuntime } from "./runtime.ts"
import type { CompactionWiring } from "./types.ts"

export function startCompaction(
  context: Context,
  wiring: ToolWiring,
  ui: MemoryUi,
  extra: CompactionWiring,
): CompactionRuntime {
  return new CompactionRuntime({
    paths: wiring.paths,
    workingFolder: wiring.workingFolder,
    sessions: wiring.sessions,
    ui: ui.port,
    domain: { session: context.session, storage: context.storage },
    keepTokens: extra.keepTokens,
    records: extra.records,
    observeBeforeCut: extra.observeBeforeCut,
  })
}
