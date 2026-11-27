import type { CommandDefinition } from "@opencode/plugin/promise/command"

import {
  type ChatModelReference,
  type ConfigRepairDraft,
  prepareMemorySettings,
  prepareMemorySetup,
  proposeMemorySetup,
  type SetupPreparation,
  type SetupVaultMode,
  setupMemory,
} from "#src/usecases"
import {
  MEMORY_SETUP_COMMAND,
  MEMORY_SETUP_DESCRIPTION,
  RELOAD_NOTE,
  REPAIR_CONFIRM_LINE,
  REPAIR_TITLE,
  REPLACE_LINE,
  SETUP_AGENT_MODEL_TITLE,
  SETUP_ATTACH_OPTION,
  SETUP_CANCELLED,
  SETUP_CREATE_OPTION,
  SETUP_DONE,
  SETUP_KEEP_VAULT_TITLE,
  SETUP_MODE_TITLE,
  SETUP_NO_MODEL,
  SETUP_OBSERVER_MODEL_TITLE,
  SETUP_VAULT_PLACEHOLDER,
  SETUP_VAULT_TITLE,
} from "./constants.ts"
import { disclosureText } from "./disclosure.ts"
import { chooseModel } from "./models.ts"
import { registrationOf } from "./portal.ts"
import { describeRegistered, describeRegistrationFailure } from "./registration-report.ts"
import { runSettingsScreen } from "./settings-screen.ts"
import type { CommandUi, CommandWiring, CurrentModel, VaultStep } from "./types.ts"

export function memorySetupCommand(wiring: CommandWiring): CommandDefinition {
  return {
    name: MEMORY_SETUP_COMMAND,
    description: MEMORY_SETUP_DESCRIPTION,
    execute: (input) => runMemorySetup(wiring, input.sessionID),
  }
}

async function runMemorySetup(wiring: CommandWiring, sessionID: string): Promise<void> {
  const settings = await prepareMemorySettings(registrationOf(wiring, sessionID))
  if (settings.succeeded) {
    const changeGlobalVault = () => changeVault(wiring, sessionID)
    return runSettingsScreen(wiring, sessionID, changeGlobalVault)
  }
  await runFirstSetup(wiring, sessionID)
}

async function runFirstSetup(wiring: CommandWiring, sessionID: string): Promise<void> {
  const preparation = await prepareSetup(wiring, sessionID)
  if (!preparation) return
  if (!(await confirmRepair(wiring.ui, sessionID, preparation.draft))) return cancelled(wiring, sessionID)
  if (await noModelToChoose(wiring, sessionID, preparation.draft)) return
  const draft = await chooseModels(wiring, sessionID, preparation.draft)
  if (!draft) return cancelled(wiring, sessionID)
  await commitVault(wiring, sessionID, { snapshot: preparation.snapshot, draft })
}

async function changeVault(wiring: CommandWiring, sessionID: string): Promise<void> {
  const preparation = await prepareSetup(wiring, sessionID)
  if (!preparation) return
  await commitVault(wiring, sessionID, preparation)
}

async function commitVault(wiring: CommandWiring, sessionID: string, preparation: VaultStep): Promise<void> {
  const { snapshot, draft } = preparation
  const mode = await askMode(wiring.ui, sessionID, draft)
  if (!mode) return cancelled(wiring, sessionID)
  const vault = await askVault(wiring.ui, sessionID, draft)
  if (typeof vault !== "string") return cancelled(wiring, sessionID)
  const proposal = await proposeMemorySetup({ draft, vault, mode }, registrationOf(wiring, sessionID))
  if (!proposal.succeeded) return wiring.ui.notify(sessionID, proposal.problems.join("\n"), "error")
  await wiring.ui.notify(sessionID, disclosureText(proposal.output.disclosures), "warning")
  const request = {
    config: proposal.output.config,
    expectedHash: snapshot.hash,
    replacementConfirmed: draft.replacementRequired,
  }
  const result = await setupMemory(request, registrationOf(wiring, sessionID))
  if (!result.succeeded) return wiring.ui.notify(sessionID, describeRegistrationFailure(result), "error")
  const saved = describeRegistered(`${SETUP_DONE} ${proposal.output.config.global.vault}`, result.output)
  await wiring.ui.notify(sessionID, `${saved}\n${RELOAD_NOTE}`, "info")
}

function cancelled(wiring: CommandWiring, sessionID: string): void {
  void wiring.ui.notify(sessionID, SETUP_CANCELLED, "info")
}

async function prepareSetup(wiring: CommandWiring, sessionID: string): Promise<SetupPreparation | null> {
  const preparation = await prepareMemorySetup({ selectedModel: null }, registrationOf(wiring, sessionID))
  if (!preparation.succeeded) {
    await wiring.ui.notify(sessionID, preparation.problems.join("\n"), "error")
    return null
  }
  return preparation.output
}

async function noModelToChoose(wiring: CommandWiring, sessionID: string, draft: ConfigRepairDraft): Promise<boolean> {
  const models = await wiring.catalog.chatModels()
  if (models.length > 0) return false
  const resolved = [draft.observer.model, draft.consolidator.model, draft.memoryAgent.model].every(modelResolved)
  if (resolved) return false
  await wiring.ui.notify(sessionID, SETUP_NO_MODEL, "error")
  return true
}

function modelResolved(model: ConfigRepairDraft["observer"]["model"]): boolean {
  return typeof model.provider === "string" && typeof model.id === "string"
}

async function inUseOf(wiring: CommandWiring, sessionID: string): Promise<CurrentModel> {
  const inUse = await wiring.catalog.inUse(sessionID)
  if (!inUse) return {}
  return { provider: inUse.provider, id: inUse.id }
}

async function chooseModels(
  wiring: CommandWiring,
  sessionID: string,
  draft: ConfigRepairDraft,
): Promise<ConfigRepairDraft | null> {
  const models = await wiring.catalog.chatModels()
  const inUse = await inUseOf(wiring, sessionID)
  const observer = await chooseModel(
    wiring.ui,
    sessionID,
    models,
    SETUP_OBSERVER_MODEL_TITLE,
    draft.observer.model,
    inUse,
  )
  if (!observer) return null
  const agent = await chooseModel(wiring.ui, sessionID, models, SETUP_AGENT_MODEL_TITLE, draft.memoryAgent.model, {})
  if (!agent) return null
  return observerDraft(draft, observer, agent)
}

function observerDraft(
  draft: ConfigRepairDraft,
  observer: ChatModelReference,
  agent: ChatModelReference,
): ConfigRepairDraft {
  return {
    ...draft,
    observer: { ...draft.observer, model: observer },
    consolidator: { ...draft.consolidator, model: observer },
    memoryAgent: { model: agent },
  }
}

async function confirmRepair(ui: CommandUi, sessionID: string, draft: ConfigRepairDraft): Promise<boolean> {
  if (draft.problems.length === 0 && !draft.replacementRequired) return true
  const lines = draft.problems.map((problem) => `- ${problem}`)
  if (draft.replacementRequired) lines.push(REPLACE_LINE)
  return ui.confirm(sessionID, REPAIR_TITLE, [...lines, REPAIR_CONFIRM_LINE].join("\n"))
}

async function askMode(ui: CommandUi, sessionID: string, draft: ConfigRepairDraft): Promise<SetupVaultMode | null> {
  let options = [SETUP_CREATE_OPTION, SETUP_ATTACH_OPTION]
  if (draft.global.vault) options = [SETUP_ATTACH_OPTION, SETUP_CREATE_OPTION]
  const answer = await ui.select(sessionID, SETUP_MODE_TITLE, options)
  if (answer === SETUP_CREATE_OPTION) return "create"
  if (answer === SETUP_ATTACH_OPTION) return "attach"
  return null
}

function askVault(ui: CommandUi, sessionID: string, draft: ConfigRepairDraft): Promise<string | null> {
  if (draft.global.vault) return ui.input(sessionID, SETUP_KEEP_VAULT_TITLE, draft.global.vault)
  return ui.input(sessionID, SETUP_VAULT_TITLE, SETUP_VAULT_PLACEHOLDER)
}
