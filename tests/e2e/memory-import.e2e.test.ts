import { realpath } from "node:fs/promises"

import { expect, test } from "vitest"

import { BLANK_NOTE_TYPES } from "#src/usecases"
import {
  createUiSession,
  flushSessionNotices,
  folderSnapshot,
  IMPORT_MODEL,
  importableMemory,
  notesOf,
  OM_IMPORTED_FILES,
  omFolder,
  runUiCommand,
  sessionTitles,
  startOpencodeServer,
  syntheticNotices,
  waitForPlugin,
  waitForTranscriptText,
  writeOmMemory,
} from "#test-helpers"

const PLUGIN_ID = "opencode-obsidian-memory"
const HELPER_TITLE = "obsidian-memory: import"

test("/memory-import turns .memory into notes, leaves .memory alone and removes its helper session", async () => {
  const server = await startOpencodeServer()
  await waitForPlugin(server.client, server.directory, PLUGIN_ID)
  const fixture = await importableMemory(server, IMPORT_MODEL)
  await writeOmMemory(server.directory)
  const omBefore = await folderSnapshot(omFolder(server.directory))
  const notesBefore = (await notesOf(fixture.projectVault)).map((note) => note.path)
  const sessionID = await createUiSession(server.client, server.directory)

  const importing = runUiCommand(server.client, sessionID, "memory-import")
  await importing

  await flushSessionNotices(server.client, sessionID)
  const transcript = await waitForTranscriptText(server.client, sessionID, "Imported")
  const [notice] = syntheticNotices(transcript)
  if (typeof notice !== "string") throw new Error("the import said nothing in the session")
  expect(notice).not.toContain("It stopped early")
  const om = omFolder(await realpath(server.directory))
  const expectedStart = `Imported ${OM_IMPORTED_FILES} file(s) from ${om}:`
  if (!notice.startsWith(expectedStart)) throw new Error(`the notice was ${notice}, not ${expectedStart}…`)
  const changes = /: (\d+) change\(s\) to the vaults\.$/.exec(notice)
  if (!changes) throw new Error(`the notice does not end with the change count: ${notice}`)
  expect(Number(changes.at(1))).toBeGreaterThan(0)

  const notes = await notesOf(fixture.projectVault)
  const added = notes.filter((note) => !notesBefore.includes(note.path))
  const written = added.filter((note) => note.path.split(/[\\/]/).at(-1) !== "index.md")
  expect(written.length).toBeGreaterThan(0)
  for (const note of written) {
    const text = note.text.replaceAll("\r\n", "\n")
    if (!text.startsWith("---\n"))
      throw new Error(`the note ${note.path} starts with ${JSON.stringify(text.slice(0, 80))}`)
    expect(text).toMatch(new RegExp(`\\ntype: (${BLANK_NOTE_TYPES.join("|")})\\n`))
    expect(text).toContain("\ncreated: ")
    expect(text).toContain("\nupdated: ")
    expect(text).not.toContain("During this period the user set up")
    expect(text).not.toContain("The assistant read the")
  }
  const kept = written.map((note) => `${note.path}\n${note.text}`).join("\n")
  if (!/probe host/i.test(kept)) {
    throw new Error(`no note kept the topic: ${JSON.stringify(written.map((note) => note.path))}`)
  }

  expect(await folderSnapshot(omFolder(server.directory))).toStrictEqual(omBefore)
  expect(await sessionTitles(server.client, server.directory)).not.toContain(HELPER_TITLE)
})
