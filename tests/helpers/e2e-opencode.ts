import { type ChildProcess, execFile, spawn } from "node:child_process"
import { mkdir, writeFile } from "node:fs/promises"
import { createServer } from "node:net"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

import { onTestFinished } from "vitest"

import { e2eCredentials } from "./e2e-credentials.ts"
import { serverEnvironment } from "./e2e-opencode-environment.ts"
import type {
  DecisionModels,
  OpencodeClient,
  OpencodeConfiguration,
  OpencodeServer,
  OpencodeServerOptions,
  ProviderModels,
  ServerInfo,
} from "./e2e-opencode-types.ts"
import { useTempFolder } from "./temp-folder.ts"

const START_TIMEOUT_MS = 60_000
export const E2E_PROVIDER = "omniroute"
export const E2E_MODEL = "cc/claude-haiku-5-5"

export function packageFolder(): string {
  return resolve(fileURLToPath(new URL("../..", import.meta.url)))
}

export function opencodeBinary(): string {
  const override = process.env.OPENCODE_BIN
  if (override?.trim()) return override
  const manifest = fileURLToPath(import.meta.resolve("@opencode/cli/package.json"))
  return join(dirname(manifest), "bin", "opencode.exe")
}

export async function startOpencodeServer(options?: OpencodeServerOptions): Promise<OpencodeServer> {
  const credentials = e2eCredentials()
  const home = await folderOf(options?.home)
  const directory = await folderOf(options?.directory)
  const configDirectory = join(home, ".config", "opencode")
  await mkdir(configDirectory, { recursive: true })
  const packageDirectory = packageFolder()
  const port = await freePort()
  let modelBaseUrl = credentials.url
  if (options && typeof options.modelBaseUrl === "string") modelBaseUrl = options.modelBaseUrl
  const configuration = opencodeConfiguration(packageDirectory, modelBaseUrl)
  await writeFile(join(configDirectory, "opencode.jsonc"), JSON.stringify(configuration, null, 2))
  const child = spawn(opencodeBinary(), ["serve", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: directory,
    env: serverEnvironment(home, configDirectory, credentials, options),
    stdio: "pipe",
  })
  const pid = child.pid
  if (typeof pid !== "number") throw new Error("opencode serve started without a process id")
  onTestFinished(() => stopServer(pid))
  const info = await serverInfo(child)
  const started = { client: clientOf(info, directory), directory, home, configDirectory, packageDirectory }
  return { ...started, stop: () => stopStarted(child, pid) }
}

function folderOf(folder: string | undefined): Promise<string> {
  if (typeof folder === "string") return Promise.resolve(folder)
  return useTempFolder()
}

export function opencodeConfiguration(packageDirectory: string, baseUrl: string): OpencodeConfiguration {
  const plugins = [packageDirectory.replaceAll("\\", "/")]
  return {
    plugins,
    model: `${E2E_PROVIDER}/${E2E_MODEL}`,
    providers: {
      omniroute: omnirouteProvider(baseUrl),
      typesafe: typesafeProvider(),
    },
  }
}

function typesafeProvider() {
  return {
    name: "TypeSafe",
    env: ["TYPESAFE_API_KEY"],
    package: "@opencode/ai/providers/typesafe-ai",
    settings: { baseURL: "https://api.typesafe.ai/v1" },
    models: typesafeModels(),
  }
}

function omnirouteProvider(baseUrl: string) {
  return {
    name: "OmniRoute",
    env: ["OMNIROUTE_API_KEY"],
    package: "@opencode/ai/providers/openai-compatible",
    settings: { baseURL: omnirouteBaseUrl(baseUrl) },
    models: omnirouteModels(),
  }
}

function omnirouteBaseUrl(baseUrl: string): string {
  const serverUrl = baseUrl.trim().replace(/\/+$/, "")
  if (serverUrl.endsWith("/v1")) return serverUrl
  return `${serverUrl}/v1`
}

function omnirouteModels(): ProviderModels {
  return {
    "cc/claude-haiku-5-5": {
      name: "Claude Haiku 5.5",
      package: "@opencode/ai/providers/anthropic-compatible",
      limit: { context: 1_000_000, output: 128_000 },
    },
    "opencode-go/deepseek-v4.1-flash": {
      name: "DeepSeek V4.1 Flash",
      package: "@opencode/ai/providers/openai-compatible",
      limit: { context: 1_000_000, output: 128_000 },
    },
    "cc/claude-sonnet-5-5": {
      name: "Claude Sonnet 5.5",
      package: "@opencode/ai/providers/anthropic-compatible",
      limit: { context: 1_000_000, output: 128_000 },
    },
  }
}

function typesafeModels(): DecisionModels {
  return {
    "jev-1.14.0": {
      name: "Jev 1.14.0",
      package: "@opencode/ai/providers/typesafe-ai/decisions",
      type: "decision",
      limit: { context: 64_000, output: 0 },
    },
    "jev-1.13": {
      name: "Jev 1.13",
      package: "@opencode/ai/providers/typesafe-ai/decisions",
      type: "decision",
      limit: { context: 64_000, output: 0 },
    },
  }
}

function clientOf(info: ServerInfo, directory: string): OpencodeClient {
  const credentials = Buffer.from(`${"open" + "code"}:${info.password}`).toString("base64")
  return { baseUrl: info.baseUrl, authorization: `Basic ${credentials}`, directory }
}

function serverInfo(child: ChildProcess): Promise<ServerInfo> {
  return new Promise((resolveInfo, rejectInfo) => {
    const timer = setTimeout(
      () => rejectInfo(new Error(`opencode serve did not start in ${START_TIMEOUT_MS} ms`)),
      START_TIMEOUT_MS,
    )
    let output = ""
    function settle(): void {
      const info = parseServerInfo(output)
      if (info) {
        clearTimeout(timer)
        resolveInfo(info)
      }
    }
    child.stdout?.on("data", (chunk: Buffer) => {
      output += chunk.toString()
      settle()
    })
    child.stderr?.on("data", (chunk: Buffer) => {
      output += chunk.toString()
    })
    child.once("exit", (code) => {
      clearTimeout(timer)
      rejectInfo(new Error(`opencode serve exited with code ${code}: ${output}`))
    })
  })
}

function parseServerInfo(output: string): ServerInfo | null {
  const address = /server listening on (\S+)/.exec(output)
  const password = /server password (\S+)/.exec(output)
  if (!address) return null
  if (!password) return null
  const baseUrl = address.at(1)
  const secret = password.at(1)
  if (!baseUrl) return null
  if (!secret) return null
  return { baseUrl, password: secret }
}

async function stopServer(pid: number): Promise<void> {
  if (process.platform !== "win32") {
    process.kill(pid)
    return
  }
  await promisify(execFile)("taskkill", ["/pid", String(pid), "/T", "/F"]).catch(() => undefined)
}

function stopStarted(child: ChildProcess, pid: number): Promise<void> {
  const exited = new Promise<void>((resolveExit) => child.once("exit", () => resolveExit()))
  return stopServer(pid).then(() => exited)
}

export function freePort(): Promise<number> {
  return new Promise((resolvePort, rejectPort) => {
    const probe = createServer()
    probe.once("error", rejectPort)
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address()
      probe.close(() => undefined)
      if (typeof address === "string") {
        rejectPort(new Error(`The E2E cannot use a unix socket address: ${address}`))
        return
      }
      if (!address) {
        rejectPort(new Error("The E2E could not reserve a local port"))
        return
      }
      resolvePort(address.port)
    })
  })
}
