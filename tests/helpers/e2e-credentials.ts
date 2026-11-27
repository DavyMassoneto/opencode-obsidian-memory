import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"

import type { Static } from "typebox"
import { Value } from "typebox/value"

import { StoredCredentialSchema, UserConfigSchema } from "./e2e-opencode-schemas.ts"

const OMNIROUTE = "omniroute"
const TYPESAFE = "typesafe"
const URL_ENVIRONMENT = "OMNIROUTE_URL"
const KEY_ENVIRONMENT = "OMNIROUTE_API_KEY"
const TYPESAFE_KEY_ENVIRONMENT = "TYPESAFE_API_KEY"
const ACTIVE_CREDENTIAL = `select value from credential where integration_id = ? order by active desc, time_created desc, id desc limit 1`

export interface E2eCredentials {
  url: string
  apiKey: string
  typesafeKey: string
}

export function e2eCredentials(): E2eCredentials {
  return {
    url: omnirouteUrl(),
    apiKey: storedKey(OMNIROUTE, KEY_ENVIRONMENT),
    typesafeKey: storedKey(TYPESAFE, TYPESAFE_KEY_ENVIRONMENT),
  }
}

function omnirouteUrl(): string {
  const fromEnvironment = environmentValue(URL_ENVIRONMENT)
  if (fromEnvironment) return fromEnvironment
  const fromConfiguration = configuredBaseUrl()
  if (fromConfiguration) return fromConfiguration
  throw new Error(`The E2E needs ${URL_ENVIRONMENT}, or a ${OMNIROUTE} provider with a baseURL in ${userConfigPath()}`)
}

function storedKey(integration: string, environment: string): string {
  const fromEnvironment = environmentValue(environment)
  if (fromEnvironment) return fromEnvironment
  const stored = storedApiKey(integration)
  if (stored) return stored
  throw new Error(
    `The E2E needs ${environment}: set it, or log in to ${integration} in OpenCode so ${credentialDatabasePath()} holds the key`,
  )
}

function environmentValue(name: string): string | null {
  const value = process.env[name]
  if (typeof value !== "string") return null
  if (value.trim().length === 0) return null
  return value.trim()
}

function configuredBaseUrl(): string | null {
  const text = readUserConfig()
  if (text.length === 0) return null
  const config = parseUserConfig(text)
  if (!config) return null
  const baseUrl = config.providers?.omniroute?.settings?.baseURL
  if (typeof baseUrl !== "string") return null
  if (baseUrl.trim().length === 0) return null
  return baseUrl.trim()
}

function parseUserConfig(text: string): Static<typeof UserConfigSchema> | null {
  try {
    const value = JSON.parse(dropTrailingCommas(stripComments(text)))
    if (!Value.Check(UserConfigSchema, value)) return null
    return value
  } catch {
    return null
  }
}

function readUserConfig(): string {
  const path = userConfigPath()
  if (!existsSync(path)) return ""
  return readFileSync(path, "utf8")
}

function stripComments(text: string): string {
  const parts: string[] = []
  let index = 0
  let quoted = false
  while (index < text.length) {
    const char = text.charAt(index)
    if (quoted) {
      if (char === "\\") {
        parts.push(text.slice(index, index + 2))
        index += 2
        continue
      }
      parts.push(char)
      index += 1
      if (char === '"') quoted = false
      continue
    }
    if (char === '"') {
      quoted = true
      parts.push(char)
      index += 1
      continue
    }
    index = skipComment(text, index, parts)
  }
  return parts.join("")
}

function skipComment(text: string, index: number, parts: string[]): number {
  const char = text.charAt(index)
  const next = text.charAt(index + 1)
  if (char === "/" && next === "/") {
    let end = index
    while (end < text.length && text.charAt(end) !== "\n") end += 1
    return end
  }
  if (char === "/" && next === "*") {
    let end = index + 2
    while (end < text.length && !(text.charAt(end) === "*" && text.charAt(end + 1) === "/")) end += 1
    return end + 2
  }
  parts.push(char)
  return index + 1
}

function dropTrailingCommas(text: string): string {
  const parts: string[] = []
  let index = 0
  let quoted = false
  while (index < text.length) {
    const char = text.charAt(index)
    if (char === '"') quoted = !quoted
    if (!quoted && char === "," && closesNext(text, index)) {
      index += 1
      continue
    }
    parts.push(char)
    index += 1
  }
  return parts.join("")
}

function closesNext(text: string, index: number): boolean {
  let end = index + 1
  while (end < text.length && /\s/.test(text.charAt(end))) end += 1
  const next = text.charAt(end)
  return next === "}" || next === "]"
}

function storedApiKey(integration: string): string | null {
  const path = credentialDatabasePath()
  if (!existsSync(path)) return null
  try {
    return apiKeyIn(path, integration)
  } catch (error) {
    if (!(error instanceof Error)) throw error
    return apiKeyInCopy(path, integration)
  }
}

function apiKeyIn(path: string, integration: string): string | null {
  const database = new DatabaseSync(path, { readOnly: true })
  try {
    return apiKeyOf(database, integration)
  } finally {
    database.close()
  }
}

function apiKeyInCopy(path: string, integration: string): string | null {
  const folder = mkdtempSync(join(tmpdir(), "opencode-credentials-"))
  try {
    for (const suffix of ["", "-wal", "-shm"]) {
      if (existsSync(`${path}${suffix}`)) copyFileSync(`${path}${suffix}`, join(folder, `opencode.db${suffix}`))
    }
    return apiKeyIn(join(folder, "opencode.db"), integration)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

function apiKeyOf(database: DatabaseSync, integration: string): string | null {
  const row = database.prepare(ACTIVE_CREDENTIAL).get(integration)
  if (!row) return null
  const stored = row.value
  if (typeof stored !== "string") return null
  const parsed = JSON.parse(stored)
  if (!Value.Check(StoredCredentialSchema, parsed)) return null
  const key = parsed.key
  if (typeof key !== "string") return null
  if (key.trim().length === 0) return null
  return key.trim()
}

function credentialDatabasePath(): string {
  return join(dataFolder(), "opencode.db")
}

function dataFolder(): string {
  const configured = environmentValue("XDG_DATA_HOME")
  if (configured) return join(configured, "opencode")
  return join(homedir(), ".local", "share", "opencode")
}

function userConfigPath(): string {
  const configured = environmentValue("XDG_CONFIG_HOME")
  if (configured) return join(configured, "opencode", "opencode.jsonc")
  return join(homedir(), ".config", "opencode", "opencode.jsonc")
}
