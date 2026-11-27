import { type ChildProcess, spawn } from "node:child_process"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import type { Static } from "typebox"
import Type from "typebox"
import { Value } from "typebox/value"
import { onTestFinished } from "vitest"

import { e2eCredentials } from "./e2e-credentials.ts"
import { desktopBinary } from "./e2e-desktop-binary.ts"
import { E2E_MODEL, E2E_PROVIDER, freePort, opencodeConfiguration, packageFolder } from "./e2e-opencode.ts"
import { productSettings } from "./settings.ts"

export const DESKTOP_FOLDER_PREFIX = "opencode-desktop-e2e-"

export async function useDesktopFolder(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), DESKTOP_FOLDER_PREFIX))
  onTestFinished(() => rm(folder, { recursive: true, force: true, maxRetries: 60, retryDelay: 250 }))
  return folder
}

const UIA_SCRIPT = fileURLToPath(new URL("./e2e-desktop-uia.ps1", import.meta.url))
const SCENARIO_TIMEOUT_MS = 600_000

const DesktopResultSchema = Type.Object(
  {
    step: Type.String(),
    sessions: Type.Optional(Type.Number()),
    defaultWindows: Type.Optional(Type.Number()),
    windows: Type.Optional(Type.Number()),
    found: Type.Optional(Type.Boolean()),
    ok: Type.Optional(Type.Boolean()),
    url: Type.Optional(Type.String()),
    item: Type.Optional(Type.String()),
    title: Type.Optional(Type.String()),
    name: Type.Optional(Type.String()),
    value: Type.Optional(Type.String()),
    sessionID: Type.Optional(Type.String()),
    error: Type.Optional(Type.String()),
  },
  { additionalProperties: true },
)

export type DesktopResult = Static<typeof DesktopResultSchema>

export interface DesktopScenario {
  results: readonly DesktopResult[]
  root: string
  project: string
  vault: string
  configPath: string
  port: number
}

export async function runDesktopScenario(): Promise<DesktopScenario> {
  const root = await useDesktopFolder()
  const project = join(root, "home")
  const vault = join(root, "vault")
  const projectVault = join(root, "project-vault")
  const configDirectory = join(root, "config")
  const dataDirectory = join(configDirectory, "opencode-obsidian-memory")
  await mkdir(join(root, "desktop-root", "desktop"), { recursive: true })
  await mkdir(join(project, "AppData", "Roaming"), { recursive: true })
  await mkdir(join(project, "AppData", "Local"), { recursive: true })
  await mkdir(join(project, "Documents"), { recursive: true })
  await mkdir(dataDirectory, { recursive: true })
  await mkdir(vault, { recursive: true })
  await mkdir(projectVault, { recursive: true })
  await writeFile(
    join(configDirectory, "opencode.json"),
    JSON.stringify(opencodeConfiguration(packageFolder(), e2eCredentials().url)),
  )
  const port = await freePort()
  const password = `e2e-${crypto.randomUUID()}`
  await writeFile(join(configDirectory, "service.json"), JSON.stringify({ port, password }))
  await writeFile(
    join(root, "desktop-root", "desktop", "opencode.settings"),
    JSON.stringify({ firstLaunchOnboardingComplete: true }),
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
  const results = await uiaResults({ root, port, password, project, vault: projectVault })
  return { results, root, project, vault: projectVault, configPath: join(dataDirectory, "config.json"), port }
}

interface ScenarioInput {
  root: string
  port: number
  password: string
  project: string
  vault: string
}

function uiaResults(input: ScenarioInput): Promise<DesktopResult[]> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      "pwsh",
      [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        UIA_SCRIPT,
        "-Root",
        input.root,
        "-Exe",
        desktopBinary(),
        "-Port",
        String(input.port),
        "-Password",
        input.password,
        "-Project",
        input.project,
        "-Vault",
        input.vault,
      ],
      { env: scenarioEnvironment(), stdio: "pipe", windowsHide: true },
    )
    collectResults(child, resolve, reject)
  })
}

function scenarioEnvironment(): NodeJS.ProcessEnv {
  const credentials = e2eCredentials()
  return {
    ...process.env,
    OMNIROUTE_URL: credentials.url,
    OMNIROUTE_API_KEY: credentials.apiKey,
    TYPESAFE_API_KEY: credentials.typesafeKey,
  }
}

export type DesktopResultsSink = (results: DesktopResult[]) => void
export type DesktopFailureSink = (error: Error) => void

function collectResults(child: ChildProcess, resolve: DesktopResultsSink, reject: DesktopFailureSink): void {
  const results: DesktopResult[] = []
  let output = ""
  let errors = ""
  let pendingLine = ""
  const timer = setTimeout(() => {
    child.kill()
    reject(new Error(`The desktop scenario did not finish in ${SCENARIO_TIMEOUT_MS} ms:\n${output}\n${errors}`))
  }, SCENARIO_TIMEOUT_MS)
  child.stdout?.on("data", (chunk: Buffer) => {
    const text = chunk.toString()
    output += text
    pendingLine += text
    const lines = pendingLine.split(/\r?\n/)
    const last = lines.pop()
    pendingLine = ""
    if (typeof last === "string") pendingLine = last
    for (const line of lines) {
      if (!line.startsWith("RESULT ")) continue
      const parsed = parseResult(line)
      if (parsed) results.push(parsed)
    }
  })
  child.stderr?.on("data", (chunk: Buffer) => {
    errors += chunk.toString()
  })
  child.once("exit", (code) => {
    clearTimeout(timer)
    const failure = results.find((result) => result.step === "failure")
    if (failure) {
      reject(new Error(`The desktop scenario failed at '${String(failure.error)}':\n${output}\n${errors}`))
      return
    }
    if (code !== 0) {
      reject(new Error(`The desktop scenario exited with code ${code}:\n${output}\n${errors}`))
      return
    }
    resolve(results)
  })
}

function parseResult(line: string): DesktopResult | null {
  try {
    const value = JSON.parse(line.slice("RESULT ".length))
    if (!Value.Check(DesktopResultSchema, value)) return null
    return value
  } catch {
    return null
  }
}
