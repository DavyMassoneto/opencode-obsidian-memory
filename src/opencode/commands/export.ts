import type { CommandDefinition } from "@opencode/plugin/promise/command"

import { hostPathPlatform } from "#src/opencode/paths"
import { type ExportedMemory, exportMemory } from "#src/usecases"
import {
  EXPORT_CANCELLED,
  EXPORT_DONE,
  EXPORT_FOLDER_TITLE,
  EXPORT_NAME_TAKEN,
  EXPORT_NAME_TITLE,
  EXPORT_SETUP_HINT,
  MEMORY_EXPORT_COMMAND,
  MEMORY_EXPORT_DESCRIPTION,
} from "./constants.ts"
import { defaultExportName } from "./name.ts"
import { registrationOf } from "./portal.ts"
import type { CommandUi, CommandWiring, ExportFailure } from "./types.ts"

export function memoryExportCommand(wiring: CommandWiring): CommandDefinition {
  return {
    name: MEMORY_EXPORT_COMMAND,
    description: MEMORY_EXPORT_DESCRIPTION,
    execute: (input) => runMemoryExport(wiring, input.sessionID),
  }
}

async function runMemoryExport(wiring: CommandWiring, sessionID: string): Promise<void> {
  const ui = wiring.ui
  const folder = await askOrDefault(ui, sessionID, EXPORT_FOLDER_TITLE, wiring.workingFolder)
  if (typeof folder !== "string") return ui.notify(sessionID, EXPORT_CANCELLED, "info")
  const suggested = defaultExportName(new Date())
  for (;;) {
    const fileName = await askOrDefault(ui, sessionID, EXPORT_NAME_TITLE, suggested)
    if (typeof fileName !== "string") return ui.notify(sessionID, EXPORT_CANCELLED, "info")
    const request = { folder, fileName, platform: hostPathPlatform(process.platform) }
    const result = await exportMemory(request, registrationOf(wiring, sessionID))
    if (result.succeeded) return ui.notify(sessionID, describeExported(result.output), "info")
    if (result.reason !== "exists") return ui.notify(sessionID, describeRefusal(result), "error")
    await ui.notify(sessionID, `${fileName} ${EXPORT_NAME_TAKEN}`, "error")
  }
}

async function askOrDefault(ui: CommandUi, sessionID: string, title: string, fallback: string): Promise<string | null> {
  const answer = await ui.input(sessionID, title, fallback)
  if (typeof answer !== "string") return null
  if (answer.trim() === "") return fallback
  return answer.trim()
}

function describeRefusal(result: ExportFailure): string {
  const lines = [...result.problems]
  if (result.reason === "not-configured" || result.reason === "invalid-config") lines.push(EXPORT_SETUP_HINT)
  return lines.join("\n")
}

function describeExported(output: ExportedMemory): string {
  return `${EXPORT_DONE} ${output.files} files from ${output.vaults.join(" and ")} to ${output.path}`
}
