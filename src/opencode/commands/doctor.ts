import type { CommandDefinition } from "@opencode/plugin/promise/command"

import type { NotifyLevel } from "#src/opencode/ui"
import type { ChatModelAuth, ChatModelPort, CompactionResolution } from "#src/usecases"
import {
  BLANK_NOTE_TYPES,
  completeBlankMemory,
  type DecisionProbe,
  type DiagnosedMemory,
  diagnoseMemory,
  type EmbeddingProbe,
  type VaultReport,
} from "#src/usecases"
import {
  COMPLETE_BODY_TITLE,
  COMPLETE_CONFIRM_MESSAGE,
  COMPLETE_SKIPPED,
  COMPLETE_TYPE_TITLE,
  COMPLETED,
  DOCTOR_SETUP_HINT,
  MEMORY_DOCTOR_COMMAND,
  MEMORY_DOCTOR_DESCRIPTION,
} from "./constants.ts"
import { renderDoctorReport } from "./doctor-report.ts"
import { registrationOf } from "./portal.ts"
import type { BlankTarget, CatalogPort, ChatModelOption, CommandWiring } from "./types.ts"

export function memoryDoctorCommand(wiring: CommandWiring): CommandDefinition {
  return {
    name: MEMORY_DOCTOR_COMMAND,
    description: MEMORY_DOCTOR_DESCRIPTION,
    execute: (input) => runMemoryDoctor(wiring, input.sessionID),
  }
}

async function runMemoryDoctor(wiring: CommandWiring, sessionID: string): Promise<void> {
  const models = await wiring.catalog.chatModels()
  const request = {
    port: modelPort(models, wiring.catalog),
    embeddings: embeddingsProbe(wiring),
    decision: decisionProbe(models, wiring.catalog),
    omLoaded: await wiring.omLoaded(),
  }
  const diagnosed = await diagnoseMemory(request, registrationOf(wiring, sessionID))
  if (!diagnosed.succeeded) {
    return wiring.ui.notify(sessionID, [...diagnosed.problems, DOCTOR_SETUP_HINT].join("\n"), "error")
  }
  const compaction = await wiring.compaction()
  await wiring.ui.notify(
    sessionID,
    renderDoctorReport(diagnosed.output, compaction),
    levelOf(diagnosed.output, compaction),
  )
  for (const target of blankTargets(diagnosed.output)) {
    await offerCompletion(wiring, sessionID, target)
  }
}

function modelPort(models: readonly ChatModelOption[], catalog: CatalogPort): ChatModelPort<ChatModelOption> {
  return {
    find: (provider, id) =>
      models.find((option) => option.reference.provider === provider && option.reference.id === id),
    configured: () => true,
    auth: (option) => authOf(catalog, option.reference.provider),
  }
}

async function authOf(catalog: CatalogPort, provider: string): Promise<ChatModelAuth> {
  const configured = await catalog.configured(provider)
  if (configured) return { ok: true }
  return { ok: false, error: `OpenCode has no credentials for ${provider}` }
}

function embeddingsProbe(wiring: CommandWiring): EmbeddingProbe {
  return {
    modelCachePath: wiring.paths.modelCachePath,
    hasCredentials: (provider) => wiring.catalog.configured(provider),
  }
}

function decisionProbe(models: readonly ChatModelOption[], catalog: CatalogPort): DecisionProbe {
  return {
    hasClassifier: (provider, model) =>
      models.some((option) => option.reference.provider === provider && option.reference.id === model),
    hasCredentials: (provider) => catalog.configured(provider),
  }
}

function blankTargets(diagnosed: DiagnosedMemory): BlankTarget[] {
  const reports: VaultReport[] = []
  for (const report of diagnosed.vaults) {
    if ("blanks" in report) reports.push(report)
  }
  return reports.flatMap((report) => report.blanks.map((blank) => ({ vault: report.vault, blank })))
}

function levelOf(diagnosed: DiagnosedMemory, compaction: CompactionResolution): NotifyLevel {
  if (compaction.problems.length > 0) return "warning"
  for (const report of diagnosed.vaults) {
    if ("problems" in report) return "warning"
    const { diagnosis } = report
    const found = [diagnosis.invalid, diagnosis.duplicateIds, diagnosis.blank, diagnosis.temporaries]
    if (found.some((items) => items.length > 0) || report.unreadable.length > 0) return "warning"
  }
  if (diagnosed.omLoaded) return "warning"
  if (diagnosed.models.some((report) => report.check.status !== "ok")) return "warning"
  if (diagnosed.embeddings.status !== "ready") return "warning"
  if ("problem" in diagnosed.decision) return "warning"
  if (diagnosed.cutoffs.gate.source === "missing" || diagnosed.cutoffs.relevance.source === "missing") return "warning"
  return "info"
}

async function offerCompletion(wiring: CommandWiring, sessionID: string, target: BlankTarget): Promise<void> {
  const { vault, blank } = target
  const label = `${vault}/${blank.path}`
  const type = await wiring.ui.select(sessionID, `${COMPLETE_TYPE_TITLE} (${label})`, BLANK_NOTE_TYPES)
  if (!isNoteType(type)) return wiring.ui.notify(sessionID, `${COMPLETE_SKIPPED} ${label}`, "info")
  let body = ""
  if (blank.empty) {
    const typed = await wiring.ui.input(sessionID, `${COMPLETE_BODY_TITLE} (${label})`, "")
    if (typeof typed !== "string" || typed.trim() === "") {
      return wiring.ui.notify(sessionID, `${COMPLETE_SKIPPED} ${label}`, "info")
    }
    body = typed
  }
  const question = `Complete ${label} as a ${type} note?`
  if (!(await wiring.ui.confirm(sessionID, question, COMPLETE_CONFIRM_MESSAGE))) {
    return wiring.ui.notify(sessionID, `${COMPLETE_SKIPPED} ${label}`, "info")
  }
  const request = { vault, path: blank.path, expectedHash: blank.rawHash, type, body }
  const result = await completeBlankMemory(request, registrationOf(wiring, sessionID))
  if (!result.succeeded) return wiring.ui.notify(sessionID, result.problems.join("\n"), "error")
  const warnings = result.output.maintenanceProblems.map((problem) => `\nMaintenance warning: ${problem}`)
  await wiring.ui.notify(sessionID, `${COMPLETED} ${label} as a ${type} note.${warnings.join("")}`, "info")
}

function isNoteType(value: string | null): value is (typeof BLANK_NOTE_TYPES)[number] {
  if (typeof value !== "string") return false
  return BLANK_NOTE_TYPES.some((type) => type === value)
}
