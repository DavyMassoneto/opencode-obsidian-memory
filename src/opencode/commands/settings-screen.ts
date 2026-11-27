import { prepareMemorySettings } from "#src/usecases"
import { DONE_LABEL, SETTINGS_TITLE } from "./constants.ts"
import { registrationOf } from "./portal.ts"
import { settingLines } from "./settings-lines.ts"
import type { CommandWiring, VaultChanger } from "./types.ts"

export async function runSettingsScreen(
  wiring: CommandWiring,
  sessionID: string,
  changeGlobalVault: VaultChanger,
): Promise<void> {
  for (;;) {
    const context = registrationOf(wiring, sessionID)
    const prepared = await prepareMemorySettings(context)
    if (!prepared.succeeded) {
      if (!context.signal.aborted) await wiring.ui.notify(sessionID, prepared.problems.join("\n"), "error")
      return
    }
    const state = prepared.output
    const lines = settingLines(state.config)
    const labels = [...lines.map((line) => line.label), DONE_LABEL]
    const answer = await wiring.ui.select(sessionID, SETTINGS_TITLE, labels)
    const line = lines.find((_entry, index) => labels[index] === answer)
    if (!line) return
    const env = { sessionID, ui: wiring.ui, catalog: wiring.catalog, deps: { changeGlobalVault }, context, state }
    await line.edit(env)
  }
}
