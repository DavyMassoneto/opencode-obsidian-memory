import { changeMemorySettings } from "#src/usecases"
import { RELOAD_NOTE, SAVED } from "./constants.ts"
import type { Saving, SettingsEnv } from "./types.ts"

export async function saveChange(env: SettingsEnv, saving: Saving): Promise<boolean> {
  const request = { change: saving.change, expectedHash: env.state.hash }
  const result = await changeMemorySettings(request, env.context)
  if (!result.succeeded) {
    if (result.reason !== "cancelled") await env.ui.notify(env.sessionID, result.problems.join("\n"), "error")
    return false
  }
  const lines = [`${SAVED} ${saving.what}.`]
  if (saving.reload) lines.push(RELOAD_NOTE)
  lines.push(...result.output.warnings.map((warning) => `- ${warning}`))
  await env.ui.notify(env.sessionID, lines.join("\n"), "info")
  return true
}
