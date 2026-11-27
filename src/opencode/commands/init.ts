import type { CommandDefinition } from "@opencode/plugin/promise/command"

import { checkProjectName, type InitPreparation, initProjectMemory, prepareProjectInit } from "#src/usecases"
import {
  INIT_CANCELLED,
  INIT_DONE,
  INIT_NAME_TITLE,
  INIT_REPOINT_VAULT_TITLE,
  INIT_SETUP_HINT,
  INIT_VAULT_PLACEHOLDER,
  INIT_VAULT_TITLE,
  MEMORY_INIT_COMMAND,
  MEMORY_INIT_DESCRIPTION,
} from "./constants.ts"
import { registrationOf } from "./portal.ts"
import { describeRegistered, describeRegistrationFailure } from "./registration-report.ts"
import type { CommandUi, CommandWiring } from "./types.ts"

export function memoryInitCommand(wiring: CommandWiring): CommandDefinition {
  return {
    name: MEMORY_INIT_COMMAND,
    description: MEMORY_INIT_DESCRIPTION,
    execute: (input) => runMemoryInit(wiring, input.sessionID),
  }
}

async function runMemoryInit(wiring: CommandWiring, sessionID: string): Promise<void> {
  const ui = wiring.ui
  const preparation = await prepareProjectInit(registrationOf(wiring, sessionID))
  if (!preparation.succeeded) {
    const lines = [...preparation.problems]
    if (preparation.reason !== "unreadable") lines.push(INIT_SETUP_HINT)
    return ui.notify(sessionID, lines.join("\n"), "error")
  }
  const name = await askName(ui, sessionID, preparation.output)
  if (typeof name !== "string") return ui.notify(sessionID, INIT_CANCELLED, "info")
  const vault = await askVault(ui, sessionID, preparation.output)
  if (typeof vault !== "string") return ui.notify(sessionID, INIT_CANCELLED, "info")
  const committed = await initProjectMemory(
    { name, vault, expectedHash: preparation.output.expectedHash },
    registrationOf(wiring, sessionID),
  )
  if (!committed.succeeded) return ui.notify(sessionID, describeRegistrationFailure(committed), "error")
  await ui.notify(sessionID, describeRegistered(`${INIT_DONE} ${name}`, committed.output), "info")
}

async function askName(ui: CommandUi, sessionID: string, preparation: InitPreparation): Promise<string | null> {
  if (preparation.existing) return preparation.existing.name
  for (;;) {
    const answer = await ui.input(sessionID, INIT_NAME_TITLE, preparation.defaultName)
    if (typeof answer !== "string") return null
    const checked = checkProjectName(preparation, answer)
    if (checked.succeeded) return checked.output
    await ui.notify(sessionID, checked.problems.join("\n"), "error")
  }
}

async function askVault(ui: CommandUi, sessionID: string, preparation: InitPreparation): Promise<string | null> {
  if (preparation.existing) return ui.input(sessionID, INIT_REPOINT_VAULT_TITLE, INIT_VAULT_PLACEHOLDER)
  return ui.input(sessionID, INIT_VAULT_TITLE, INIT_VAULT_PLACEHOLDER)
}
