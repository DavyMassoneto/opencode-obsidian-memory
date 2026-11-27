import { access, mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"

import Type from "typebox"
import { Value } from "typebox/value"
import { expect, test } from "vitest"

import {
  E2E_MODEL,
  E2E_PROVIDER,
  e2eCredentials,
  opencodeBinary,
  opencodeConfiguration,
  packageFolder,
  productSettings,
  serverEnvironment,
  startTuiTerminal,
  type TuiTerminal,
  useTuiFolder,
} from "#test-helpers"

const MEMORY_CONFIG_COMMAND = "/memory-setup"

const MemoryConfigSchema = Type.Object(
  { global: Type.Object({ vault: Type.String() }, { additionalProperties: true }) },
  { additionalProperties: true },
)

test("the terminal dialogs of /memory-setup are answered in the TUI, its notices show as toasts and the config lands on disk", async () => {
  const home = await useTuiFolder()
  const project = await useTuiFolder()
  const configDirectory = join(home, ".config", "opencode")
  await mkdir(configDirectory, { recursive: true })
  const credentials = e2eCredentials()
  await writeFile(
    join(configDirectory, "opencode.jsonc"),
    JSON.stringify(opencodeConfiguration(packageFolder(), credentials.url), null, 2),
  )
  const environment = serverEnvironment(home, configDirectory, credentials, {
    databasePath: join(home, "opencode.db"),
  })
  const tui = startTuiTerminal({ binary: opencodeBinary(), cwd: project, env: environment })
  const vault = join(project, "vault")
  try {
    await tui.visible("Ask anything")
    tui.write("\r")
    await submitCommand(tui, MEMORY_CONFIG_COMMAND, "Choose or attach the global memory vault")
    await tui.until(
      (screen) => screen.includes("Chat model for the observer"),
      "the observer model dialog of the terminal part",
    )
    tui.write("\r")
    await tui.until(
      (screen) => screen.includes("Chat model for the memory agent"),
      "the memory agent model dialog of the terminal part",
    )
    tui.write("\r")
    await tui.until((screen) => screen.includes("Global memory vault"), "the vault mode dialog of the terminal part")
    tui.write("\r")
    await tui.until((screen) => screen.includes("Vault folder (absolute path)"), "the vault path dialog")
    tui.write(vault)
    await tui.until((screen) => screen.includes("\\vault"), "the typed vault path in the dialog")
    tui.write("\r")
    const disclosure = await tui.until((screen) => screen.includes("Before setup:"), "the disclosure notice")
    expect(disclosure).toContain("Before setup: what leaves this machine")
    const notice = await tui.until((screen) => screen.includes("Memory is set up. Global vault:"), "the setup toast")
    expect(notice).toContain("Memory is set up. Global vault:")

    const configPath = join(configDirectory, "opencode-obsidian-memory", "config.json")
    const config = JSON.parse(await readFile(configPath, "utf8"))
    if (!Value.Check(MemoryConfigSchema, config)) throw new Error(`the config is unreadable: ${JSON.stringify(config)}`)
    expect(config.global.vault).toBe(vault)
    await access(vault)

    tui.write("/exit")
    await tui.until((screen) => screen.includes("Exit"), "the exit dialog")
    tui.write("\r")
    expect(await tui.exited()).toBe(0)
  } finally {
    await tui.kill()
  }
})

const OBSERVATION_PROMPT =
  "Background on the orders page for this project, so that you know it. The orders page lives in src/orders/OrdersPage.tsx " +
  "and lists every order of the shop with its customer, its total and its status. Today it has a button that exports the " +
  "visible rows to a CSV file, and the export is written in src/orders/export.ts by a function called exportOrdersCsv. The " +
  "shop owner, Marta, asked for a second button next to it that exports all the orders instead of only the visible ones. " +
  "Marta also decided that CSV files must use a semicolon as the separator, because her spreadsheet program is set to the " +
  "Brazilian locale, and that the new button must read Exportar tudo in the interface even though the rest of it is in " +
  "English. The tests for the export live in tests/orders/export.test.ts and there are 214 tests in the whole project, all " +
  "passing today. Davy wants the export function to stream the rows instead of building the whole file in memory, since " +
  "the shop has 80000 orders. Do not call any tool; reply with only OK."

test("the observation status shows in the terminal footer while the real observer runs", async () => {
  const home = await useTuiFolder()
  const project = await useTuiFolder()
  const vault = join(project, "vault")
  const configDirectory = join(home, ".config", "opencode")
  const dataDirectory = join(configDirectory, "opencode-obsidian-memory")
  await mkdir(dataDirectory, { recursive: true })
  await mkdir(vault, { recursive: true })
  const credentials = e2eCredentials()
  await writeFile(
    join(configDirectory, "opencode.jsonc"),
    JSON.stringify(opencodeConfiguration(packageFolder(), credentials.url), null, 2),
  )
  await writeFile(
    join(dataDirectory, "config.json"),
    JSON.stringify(
      {
        global: { vault },
        projects: [],
        ...productSettings(),
        observer: {
          model: { provider: E2E_PROVIDER, id: E2E_MODEL },
          thinking: "low",
          chunkTokens: 200,
          concurrency: 4,
        },
      },
      null,
      2,
    ),
  )
  const environment = serverEnvironment(home, configDirectory, credentials, {
    databasePath: join(home, "opencode.db"),
  })
  const tui = startTuiTerminal({ binary: opencodeBinary(), cwd: project, env: environment })
  try {
    await tui.visible("Ask anything")
    tui.write("\r")
    await submitPrompt(tui, OBSERVATION_PROMPT, "80000 orders")
    const status = await tui.until(
      (screen) => screen.includes("memory: observing"),
      "the observing status in the footer",
    )
    expect(status).toContain("memory: observing")
    const started = await tui.until(
      (screen) => screen.includes("Memory observer started:"),
      "the observer notice toast",
    )
    expect(started).toContain("Memory observer started:")

    tui.write("/exit")
    await tui.until((screen) => screen.includes("Exit"), "the exit dialog")
    tui.write("\r")
    expect(await tui.exited()).toBe(0)
  } finally {
    await tui.kill()
  }
})

async function submitPrompt(tui: TuiTerminal, text: string, marker: string): Promise<string> {
  tui.write(text)
  await tui.visible(marker)
  tui.write("\r")
  try {
    return await tui.until((screen) => screen.includes("esc interrupt"), "the running prompt", 6_000)
  } catch {
    tui.write("\r")
    return await tui.until((screen) => screen.includes("esc interrupt"), "the running prompt")
  }
}

async function submitCommand(tui: TuiTerminal, command: string, suggestion: string): Promise<void> {
  tui.write(command)
  await tui.visible(command)
  await tui.until((screen) => screen.includes(suggestion), "the command suggestion")
  tui.write("\r")
  await tui.until((screen) => !screen.includes(suggestion), "the command suggestion to close")
  tui.write("\r")
}
