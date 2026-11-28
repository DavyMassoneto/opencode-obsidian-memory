import { homedir } from "node:os"

import { Plugin } from "@opencode/plugin"
import type { Context } from "@opencode/plugin/promise/plugin"
import type { Registration } from "@opencode/plugin/promise/registration"
import type { SessionDomain } from "@opencode/plugin/promise/session"
import type { ToolDomain } from "@opencode/plugin/promise/tool"

import { type CatalogDomain, catalogDomain, commandWiring, omLoadedOf, registerCommands } from "#src/opencode/commands"
import { helperCompletion, removeHelperSessions } from "#src/opencode/completion"
import { type StartedCycle, startCycle } from "#src/opencode/cycle"
import { type ClassifierAvailable, jevSource, TYPESAFE_PROVIDER } from "#src/opencode/jev"
import { memoryAddTool } from "#src/opencode/memory-add"
import { memoryArchiveTool } from "#src/opencode/memory-archive"
import { memoryGetTool } from "#src/opencode/memory-get"
import { MemoryMap } from "#src/opencode/memory-map"
import { memorySearchTool } from "#src/opencode/memory-search"
import { memorySucceedTool } from "#src/opencode/memory-succeed"
import { memoryUpdateTool } from "#src/opencode/memory-update"
import { compactionConfigPaths } from "#src/opencode/opencode-config"
import { hostConfigFolders, memoryDataPaths } from "#src/opencode/paths"
import { type ContextMemoryEvent, injectAfter, lastUserPrompt, RelevantMemory } from "#src/opencode/relevant-memory"
import { SemanticRuntime } from "#src/opencode/semantic"
import { MemorySessionKeeper } from "#src/opencode/session"
import { NO_MEMORY_NOTICE, SessionMemory } from "#src/opencode/session-start"
import { type MemoryUi, memoryUi, type UiPort } from "#src/opencode/ui"
import { vaultGuardHandler } from "#src/opencode/vault-guard"
import type { ToolWiring } from "#src/opencode/wiring"
import { resolveCompactionSettings } from "#src/usecases"

export default Plugin.define({
  id: "opencode-obsidian-memory",
  setup: async (context) => {
    const home = homedir()
    const workingFolder = context.location.directory
    await removeHelperSessions(context.session)
    const paths = memoryDataPaths(hostConfigFolders(home))
    const semantic = new SemanticRuntime(paths.modelCachePath)
    const sessions = new MemorySessionKeeper(semantic.source)
    const wiring: ToolWiring = { paths, sessions, workingFolder }
    const memory = new SessionMemory(wiring)
    const map = new MemoryMap(wiring)
    const ui = await memoryUi({ rpc: context.rpc, tool: context.tool, session: context.session })
    const catalog = catalogDomain({
      models: () => context.model.list(),
      providers: () => context.provider.list(),
      session: (sessionID: string) => context.session.get({ sessionID }),
    })
    const relevant = new RelevantMemory(
      wiring,
      jevSource(context.experimental.generate, classifierAvailableOf(catalog)),
      ui.port,
    )
    const registrations: Registration[] = []
    registrations.push(await registerTools(context.tool, wiring))
    registrations.push(await registerContext(context.session, memory, relevant, map, ui.port))
    registrations.push(
      await context.tool.hook("execute.before", vaultGuardHandler(paths.configPath, home, workingFolder)),
    )
    registrations.push(await registerMemoryCommands(context, wiring, ui.port, home, catalog))
    const cycle = await startCycle(context, wiring, ui, home)
    return () => stop(context, sessions, memory, relevant, registrations, ui, semantic, cycle, map)
  },
})

async function registerMemoryCommands(
  context: Context,
  wiring: ToolWiring,
  port: UiPort,
  home: string,
  catalog: CatalogDomain,
): Promise<Registration> {
  const commands = commandWiring({
    paths: wiring.paths,
    sessions: wiring.sessions,
    workingFolder: wiring.workingFolder,
    port,
    catalog,
    omLoaded: omLoadedOf(context.plugin),
    completion: helperCompletion({ session: context.session }),
    compaction: () => resolveCompactionSettings({ paths: compactionConfigPaths(wiring.workingFolder, home) }),
  })
  return registerCommands(context.command, commands)
}

async function stop(
  context: Context,
  sessions: MemorySessionKeeper,
  memory: SessionMemory,
  relevant: RelevantMemory,
  registrations: Registration[],
  ui: MemoryUi,
  semantic: SemanticRuntime,
  cycle: StartedCycle,
  map: MemoryMap,
): Promise<void> {
  await cycle.stop()
  await removeHelperSessions(context.session)
  sessions.stopAll()
  memory.clear()
  map.clear()
  relevant.clear()
  for (const registration of registrations) await registration.dispose()
  await ui.dispose()
  await semantic.shutdown()
}

async function registerTools(tools: ToolDomain, wiring: ToolWiring): Promise<Registration> {
  return tools.transform((editor) => {
    editor.add(memoryAddTool(wiring))
    editor.add(memorySearchTool(wiring))
    editor.add(memoryGetTool(wiring))
    editor.add(memoryUpdateTool(wiring))
    editor.add(memoryArchiveTool(wiring))
    editor.add(memorySucceedTool(wiring))
  })
}

async function registerContext(
  session: SessionDomain,
  memory: SessionMemory,
  relevant: RelevantMemory,
  map: MemoryMap,
  port: UiPort,
): Promise<Registration> {
  const told = new Set<string>()
  return session.hook("context", async (event) => {
    await injectMemoryBlock(event, memory)
    await tellUnconfigured(event, memory, port, told)
    await injectMemoryMap(event, map)
    await injectRelevantMemory(event, relevant)
  })
}

async function tellUnconfigured(
  event: ContextMemoryEvent,
  memory: SessionMemory,
  port: UiPort,
  told: Set<string>,
): Promise<void> {
  if (!memory.unconfigured(event.sessionID)) return
  if (told.has(event.sessionID)) return
  told.add(event.sessionID)
  await port.notify(event.sessionID, NO_MEMORY_NOTICE, "info")
}

async function injectMemoryMap(event: ContextMemoryEvent, map: MemoryMap): Promise<void> {
  const text = await map.textOf(event.sessionID)
  if (text.length === 0) return
  event.system.push({ type: "text", text })
}

async function injectMemoryBlock(event: ContextMemoryEvent, memory: SessionMemory): Promise<void> {
  const text = await memory.textOf(event.sessionID)
  if (text.length === 0) return
  event.system.push({ type: "text", text })
}

async function injectRelevantMemory(event: ContextMemoryEvent, relevant: RelevantMemory): Promise<void> {
  const last = lastUserPrompt(event.messages)
  if (!last) return
  const text = await relevant.textFor(event.sessionID, last.prompt)
  if (typeof text !== "string") return
  injectAfter(event.messages, last.index, text)
}

function classifierAvailableOf(catalog: CatalogDomain): ClassifierAvailable {
  return async () => catalog.providerActive(TYPESAFE_PROVIDER)
}
