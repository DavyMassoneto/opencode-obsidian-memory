import type { Context } from "@opencode/plugin/promise/plugin"

import { helperCompletion } from "#src/opencode/completion"
import type { CycleStore } from "#src/opencode/cycle-store"
import type { UiPort } from "#src/opencode/ui"
import type { ToolWiring } from "#src/opencode/wiring"
import { Rectification } from "./runtime.ts"
import type { RectificationRecords } from "./types.ts"

export function startRectification(
  context: Context,
  wiring: ToolWiring,
  ui: UiPort,
  store: CycleStore,
  recordsOf: RectificationRecords,
): Rectification {
  return new Rectification({
    paths: wiring.paths,
    workingFolder: wiring.workingFolder,
    sessions: wiring.sessions,
    completion: helperCompletion({ session: context.session }),
    store,
    ui,
    recordsOf,
  })
}
