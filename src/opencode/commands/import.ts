import { join } from "node:path"

import type { CommandDefinition } from "@opencode/plugin/promise/command"

import { type ImportReport, importOmMemory, type OmImportPlan, prepareOmImport } from "#src/usecases"
import {
  IMPORT_DONE,
  IMPORT_NO_FILES,
  IMPORT_SESSION_TITLE,
  IMPORT_SETUP_HINT,
  IMPORT_STOPPED,
  IMPORTING_STATUS,
  MEMORY_IMPORT_COMMAND,
  MEMORY_IMPORT_DESCRIPTION,
  OM_FOLDER_LABEL,
} from "./constants.ts"
import { registrationOf } from "./portal.ts"
import type { CommandWiring, ImportFailure } from "./types.ts"

export function memoryImportCommand(wiring: CommandWiring): CommandDefinition {
  return {
    name: MEMORY_IMPORT_COMMAND,
    description: MEMORY_IMPORT_DESCRIPTION,
    execute: (input) => runMemoryImport(wiring, input.sessionID),
  }
}

async function runMemoryImport(wiring: CommandWiring, sessionID: string): Promise<void> {
  const ui = wiring.ui
  const operation = registrationOf(wiring, sessionID)
  const prepared = await prepareOmImport(operation)
  if (!prepared.succeeded) return ui.notify(sessionID, describeRefusal(prepared), "error")
  const plan = prepared.output
  if (plan.files.length === 0) return ui.notify(sessionID, `${IMPORT_NO_FILES} ${folderOf(plan)}.`, "info")
  await ui.status(sessionID, IMPORTING_STATUS)
  try {
    const task = await wiring.completion.open({
      title: IMPORT_SESSION_TITLE,
      model: plan.model,
      parentID: sessionID,
    })
    try {
      await reportImport(wiring, sessionID, plan, operation, task.complete)
    } finally {
      await task.close()
    }
  } finally {
    await ui.status(sessionID, null)
  }
}

async function reportImport(
  wiring: CommandWiring,
  sessionID: string,
  plan: OmImportPlan,
  operation: Parameters<typeof prepareOmImport>[0],
  complete: Parameters<typeof importOmMemory>[2],
): Promise<void> {
  const imported = await importOmMemory(plan, operation, complete)
  if (!imported.succeeded) return wiring.ui.notify(sessionID, describeRefusal(imported), "error")
  const done = describeImported(plan, imported.output)
  if (typeof imported.output.stoppedBy === "string") {
    return wiring.ui.notify(sessionID, `${done} ${IMPORT_STOPPED} ${imported.output.stoppedBy}`, "warning")
  }
  await wiring.ui.notify(sessionID, done, "info")
}

function folderOf(plan: OmImportPlan): string {
  return join(plan.folder, OM_FOLDER_LABEL)
}

function describeImported(plan: OmImportPlan, report: ImportReport): string {
  const changes = report.applied.filter((write) => write.status === "applied").length
  return `${IMPORT_DONE} ${report.files} file(s) from ${folderOf(plan)}: ${changes} change(s) to the vaults.`
}

function describeRefusal(result: ImportFailure): string {
  const lines = [...result.problems]
  if (result.reason === "not-configured" || result.reason === "invalid-config") lines.push(IMPORT_SETUP_HINT)
  return lines.join("\n")
}
