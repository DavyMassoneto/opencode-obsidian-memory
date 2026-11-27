import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"

import type { MemoryConfig, ProjectEntry } from "#src/domain"
import type { OpencodeServer } from "./e2e-opencode-types.ts"
import { noteText, validFrontmatterLines } from "./note.ts"
import { productSettings } from "./settings.ts"

export interface MemoryFixture {
  dataFolder: string
  configPath: string
  indexPath: string
  vaultFolder: string
}

export type MemorySettings = Partial<Omit<MemoryConfig, "global" | "projects">>

export async function memoryFixture(
  server: OpencodeServer,
  settings?: MemorySettings,
  projects?: readonly ProjectEntry[],
): Promise<MemoryFixture> {
  const dataFolder = join(server.configDirectory, "opencode-obsidian-memory")
  const vaultFolder = join(server.directory, "vault")
  await mkdir(dataFolder, { recursive: true })
  await mkdir(vaultFolder, { recursive: true })
  const config: MemoryConfig = {
    global: { vault: vaultFolder },
    projects: projectListOf(projects),
    ...productSettings(),
    ...settings,
  }
  const configPath = join(dataFolder, "config.json")
  await writeFile(configPath, JSON.stringify(config, null, 2))
  return { dataFolder, configPath, indexPath: join(dataFolder, "index"), vaultFolder }
}

function projectListOf(projects: readonly ProjectEntry[] | undefined): ProjectEntry[] {
  if (!projects) return []
  return [...projects]
}

export async function writeVaultNote(
  fixture: MemoryFixture,
  statement: string,
  body: string,
  dontForget: boolean,
): Promise<string> {
  const path = join(fixture.vaultFolder, `${statement}.md`)
  const lines = [...validFrontmatterLines()]
  if (dontForget) lines.push("dontForget: true")
  await writeFile(path, noteText(lines, body))
  return path
}
