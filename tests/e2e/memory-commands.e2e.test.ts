import { access, mkdir, readdir, readFile, realpath, writeFile } from "node:fs/promises"
import { basename, dirname, join } from "node:path"

import Type from "typebox"
import { Value } from "typebox/value"
import { expect, test } from "vitest"

import { renderVaultAssets } from "#src/domain"
import { BLANK_NOTE_TYPES } from "#src/usecases"
import type { OpencodeServer, UiForm } from "#test-helpers"
import {
  createUiSession,
  flushSessionNotices,
  memoryFixture,
  replyUiForm,
  runUiCommand,
  startOpencodeServer,
  syntheticNotices,
  unzipArchive,
  waitForPlugin,
  waitForTranscriptText,
  waitForUiForm,
  writeVaultNote,
} from "#test-helpers"

const PLUGIN_ID = "opencode-obsidian-memory"

const ProjectSchema = Type.Object(
  { name: Type.String(), folder: Type.String(), vault: Type.String() },
  { additionalProperties: true },
)

const ConfigSchema = Type.Object(
  {
    global: Type.Object({ vault: Type.String() }, { additionalProperties: true }),
    projects: Type.Array(ProjectSchema),
  },
  { additionalProperties: true },
)

test("/memory-setup writes the config and /memory-export writes the archive", async () => {
  const server = await startOpencodeServer()
  await waitForPlugin(server.client, server.directory, PLUGIN_ID)
  const sessionID = await createUiSession(server.client, server.directory)
  const vault = join(server.directory, "vault")
  const answered: string[] = []

  const setup = runUiCommand(server.client, sessionID, "memory-setup")
  await answerForm(server, sessionID, answered, vault)
  await answerForm(server, sessionID, answered, vault)
  await answerForm(server, sessionID, answered, vault)
  await answerForm(server, sessionID, answered, vault)
  await setup

  await flushSessionNotices(server.client, sessionID)
  await waitForTranscriptText(server.client, sessionID, "Memory is set up. Global vault:")
  const configPath = join(server.configDirectory, "opencode-obsidian-memory", "config.json")
  const config = JSON.parse(await readFile(configPath, "utf8"))
  if (!Value.Check(ConfigSchema, config)) throw new Error(`The config is unreadable: ${JSON.stringify(config)}`)
  expect(await realpath(config.global.vault)).toBe(await realpath(vault))
  await access(vault)
})

test("/memory-export keeps the offered default folder and name, writes the archive and says so", async () => {
  const server = await startOpencodeServer()
  await waitForPlugin(server.client, server.directory, PLUGIN_ID)
  const fixture = await memoryFixture(server)
  await writeVaultNote(fixture, "Use pnpm", "Always pnpm.", false)
  const sessionID = await createUiSession(server.client, server.directory)
  const answered: string[] = []

  const exporting = runUiCommand(server.client, sessionID, "memory-export")
  await answerForm(server, sessionID, answered, "")
  await answerForm(server, sessionID, answered, "")
  await exporting

  await flushSessionNotices(server.client, sessionID)
  const transcript = await waitForTranscriptText(server.client, sessionID, "Exported")
  const zips = (await readdir(server.directory)).filter((name) => name.endsWith(".zip"))
  expect(zips).toHaveLength(1)
  const [zipName] = zips
  if (typeof zipName !== "string") throw new Error("the export wrote no archive")
  expect(zipName).toMatch(/^memory-export-\d{4}-\d{2}-\d{2}-\d{6}\.zip$/)
  const archive = join(server.directory, zipName)
  const extracted = join(server.directory, "extracted")
  await unzipArchive(archive, extracted)
  await access(extracted)
  expect(await readdir(join(extracted, "global"))).toContain("Use pnpm.md")
  const notices = syntheticNotices(transcript)
  const [notice] = notices
  if (typeof notice !== "string") throw new Error("the export said nothing in the session")
  expect(notices).toHaveLength(1)
  expect(notice.startsWith("Exported 1 files from global to")).toBe(true)
  expect(notice).toContain(zipName)
  expect(transcript).not.toContain("Export cancelled")
})

test("/memory-init registers the folder with the default name and writes the vault", async () => {
  const server = await startOpencodeServer()
  await waitForPlugin(server.client, server.directory, PLUGIN_ID)
  await memoryFixture(server)
  const sessionID = await createUiSession(server.client, server.directory)
  const vault = join(server.directory, "project-vault")
  const answered: string[] = []

  const initializing = runUiCommand(server.client, sessionID, "memory-init")
  await answerForm(server, sessionID, answered, "")
  await answerForm(server, sessionID, answered, vault)
  await initializing

  await flushSessionNotices(server.client, sessionID)
  const name = basename(server.directory)
  const transcript = await waitForTranscriptText(server.client, sessionID, `Project registered: ${name}`)
  const [notice] = syntheticNotices(transcript)
  if (typeof notice !== "string") throw new Error("the init said nothing in the session")
  expect(notice.startsWith(`Project registered: ${name}`)).toBe(true)
  expect(transcript).not.toContain("Init cancelled")
  const configPath = join(server.configDirectory, "opencode-obsidian-memory", "config.json")
  const config = JSON.parse(await readFile(configPath, "utf8"))
  if (!Value.Check(ConfigSchema, config)) throw new Error(`The config is unreadable: ${JSON.stringify(config)}`)
  const project = config.projects.at(0)
  if (!project) throw new Error("the init registered no project")
  expect(config.projects).toHaveLength(1)
  expect(project.name).toBe(name)
  expect(await realpath(project.folder)).toBe(await realpath(server.directory))
  expect(await realpath(project.vault)).toBe(await realpath(vault))
  for (const asset of renderVaultAssets()) {
    expect(await readFile(join(vault, asset.path), "utf8")).toBe(asset.content)
  }
})

test("/memory-doctor warns about what it found and leaves the vault as it was", async () => {
  const server = await startOpencodeServer()
  await waitForPlugin(server.client, server.directory, PLUGIN_ID)
  const fixture = await memoryFixture(server)
  const projectConfig = join(server.directory, "opencode.jsonc")
  await writeFile(projectConfig, JSON.stringify({ compaction: { keep: { tokens: 4321 }, auto: false } }))
  const broken = join(fixture.vaultFolder, "tools", "Broken.md")
  const blank = join(fixture.vaultFolder, "Blank.md")
  const temporary = join(fixture.vaultFolder, "tools", "Half.md.tmp-abc")
  await mkdir(dirname(broken), { recursive: true })
  await writeFile(broken, "---\nid: nope\n---\nBody.")
  await writeFile(blank, "A note written before the memory existed.")
  await writeFile(temporary, "half")
  const before = [await readFile(broken, "utf8"), await readFile(blank, "utf8"), await readFile(temporary, "utf8")]
  const [type] = BLANK_NOTE_TYPES
  if (typeof type !== "string") throw new Error("the note types are empty")
  const sessionID = await createUiSession(server.client, server.directory)
  const answered: string[] = []

  const diagnosing = runUiCommand(server.client, sessionID, "memory-doctor")
  await replyForm(server, sessionID, answered, type, "Complete this blank note")
  await replyForm(server, sessionID, answered, "No", "Complete global/Blank.md as a")
  await diagnosing

  await flushSessionNotices(server.client, sessionID)
  const transcript = await waitForTranscriptText(server.client, sessionID, "Left unchanged: global/Blank.md")
  const notices = syntheticNotices(transcript)
  const report = notices.find((text) => text.startsWith("Warning: "))
  if (typeof report !== "string") throw new Error(`the doctor report carried no warning: ${JSON.stringify(notices)}`)
  expect(report.startsWith("Warning: Memory doctor")).toBe(true)
  expect(report).toContain("Invalid notes:")
  expect(report).toContain("- tools/Broken.md:")
  expect(report).toContain("Blank notes (no frontmatter):")
  expect(report).toContain("- Blank.md")
  expect(report).toContain("Leftover temporary files:")
  expect(report).toContain("- tools/Half.md.tmp-abc")
  expect(report).toContain("Compaction (OpenCode):")
  const compactionLine = `- keep.tokens 4321 (${projectConfig})`
  if (!report.includes(compactionLine)) {
    throw new Error(`the doctor showed ${JSON.stringify(report.split("\n").slice(-8))}, not ${compactionLine}`)
  }
  expect(report).toContain("- auto off (")
  expect(report).toContain("OPENCODE_CONFIG_CONTENT and managed config are not shown")
  expect(notices).toContain("Left unchanged: global/Blank.md")
  expect([
    await readFile(broken, "utf8"),
    await readFile(blank, "utf8"),
    await readFile(temporary, "utf8"),
  ]).toStrictEqual(before)
})

async function answerForm(
  server: OpencodeServer,
  sessionID: string,
  answered: string[],
  inputValue: string,
): Promise<void> {
  const form = await waitForUiForm(server.client, sessionID, answered)
  answered.push(form.id)
  expect(await replyUiForm(server.client, sessionID, form, choiceOf(form, inputValue))).toBe(true)
}

async function replyForm(
  server: OpencodeServer,
  sessionID: string,
  answered: string[],
  value: string,
  title?: string,
): Promise<void> {
  const form = await waitForUiForm(server.client, sessionID, answered, title)
  answered.push(form.id)
  expect(await replyUiForm(server.client, sessionID, form, value)).toBe(true)
}

function choiceOf(form: UiForm, inputValue: string): string {
  for (const option of form.options) {
    if (option === "Create a new vault") return option
  }
  const first = form.options.at(0)
  if (typeof first === "string") return first
  return inputValue
}
