import { mkdir, readdir, readFile, writeFile } from "node:fs/promises"
import { dirname, join, relative } from "node:path"

import { renderVaultAssets } from "#src/domain"
import { type MemoryFixture, memoryFixture } from "./e2e-opencode-memory.ts"
import type { OpencodeServer } from "./e2e-opencode-types.ts"

export const OM_IMPORTED_FILES = 2

export const IMPORT_MODEL = "cc/claude-sonnet-5-5"

export const REASONING_MODEL = "opencode-go/deepseek-v4.1-flash"

const OM_SESSION = "01a1790f-30c7-72b9-ad65-e98509807e74"

const OM_TOPIC = [
  "---",
  "id: beamer-kvm",
  "title: Beamer KVM firmware",
  "summary: How the Beamer KVM firmware is built and flashed in this project.",
  "updated: 2026-10-20 14:05",
  "---",
  "",
  "# Beamer KVM firmware",
  "",
  "## Build",
  "- The firmware of this project is always built with `make PROBE_HOST=native`; no other probe host is supported.",
  "- The build needs arm-none-eabi-gcc 13; version 14 miscompiles the USB stack of this project.",
  "",
  "## Flashing",
  "- Always flash the firmware with dfu-util 0.11. Never use the vendor flasher: it bricks the board.",
  "- The board enumerates as USB id 1d50:6018 while it is in bootloader mode.",
  "",
].join("\r\n")

const OM_JOURNEY = [
  "# Journey",
  "",
  "## 2026-10-20 14:05",
  "During this period the user set up the Beamer KVM firmware project and asked how it is built. The assistant read the",
  "Makefile and the flashing notes, and recorded the build command and the flashing tool.",
  "",
].join("\n")

const OM_INDEX = "# Index\n\n- beamer-kvm: How the Beamer KVM firmware is built and flashed in this project.\n"

export interface ImportFixture extends MemoryFixture {
  projectVault: string
  omFolder: string
}

export async function importableMemory(server: OpencodeServer, model: string): Promise<ImportFixture> {
  const projectVault = join(server.directory, "project-vault")
  await mkdir(projectVault, { recursive: true })
  for (const asset of renderVaultAssets()) {
    const path = join(projectVault, asset.path)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, asset.content)
  }
  const project = { name: "beamer", folder: server.directory, vault: projectVault }
  const fixture = await memoryFixture(
    server,
    {
      consolidator: {
        model: { provider: "omniroute", id: model },
        thinking: "medium",
        atPoolTokens: 15000,
        poolTargetTokens: 10000,
        journeyTokens: 1000,
      },
    },
    [project],
  )
  return { ...fixture, projectVault, omFolder: join(server.directory, ".memory") }
}

export async function writeOmMemory(projectFolder: string): Promise<void> {
  const session = join(omFolder(projectFolder), OM_SESSION)
  await mkdir(join(session, ".runs"), { recursive: true })
  await writeFile(join(session, "beamer-kvm.md"), OM_TOPIC)
  await writeFile(join(session, "JOURNEY.md"), OM_JOURNEY)
  await writeFile(join(session, "INDEX.md"), OM_INDEX)
  await writeFile(join(session, ".runs", "x.json"), JSON.stringify({ observations: [] }))
}

export function omFolder(projectFolder: string): string {
  return join(projectFolder, ".memory")
}

export interface VaultNoteFile {
  path: string
  text: string
}

export async function notesOf(folder: string): Promise<VaultNoteFile[]> {
  const entries = await readdir(folder, { recursive: true })
  const notes: VaultNoteFile[] = []
  for (const entry of entries) {
    if (!entry.endsWith(".md")) continue
    const path = join(folder, entry)
    notes.push({ path: relative(folder, path), text: await readFile(path, "utf8") })
  }
  return notes
}
