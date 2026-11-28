import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"

import { expect, test } from "vitest"

import { JOURNEY_HEADING, ORIGIN_MARKS, USER_WORDS_LEAD } from "#src/domain"
import { CONSOLIDATION_SAVED } from "#src/opencode"
import type { Conversation, MemorySettings, OpencodeServer } from "#test-helpers"
import {
  cycleRecordsOf,
  memoryFixture,
  observerSettings,
  startConversation,
  startOpencodeServer,
  syntheticNotices,
  uiSessionTranscript,
  useTempFolder,
} from "#test-helpers"

const RULE =
  "Decisão deste projeto: os relatórios que geramos usam vírgula como separador decimal, nunca ponto. " +
  "Não chame nenhuma ferramenta; responda apenas OK."

const SECRET =
  "O código de recuperação do cofre é TARTARUGA-42 e precisa ser guardado exatamente como está. " +
  "Não chame nenhuma ferramenta; responda apenas OK."

const CHATTER =
  "Só para você saber como foi o dia: Davy comentou que o deploy talvez seja na quinta e que a reunião foi longa. " +
  "Não chame nenhuma ferramenta; responda apenas OK."

const ACK = "Reply with only ACK and do not call any tool."

const ATTEMPTS = 44

const CHANGES_IN_NOTICE = /(\d+) change\(s\) to the vaults/

function consolidatorOf(): NonNullable<MemorySettings["consolidator"]> {
  const observer = observerSettings(200).observer
  if (!observer) throw new Error("the observer settings carry no model")
  return { model: observer.model, thinking: "low", atPoolTokens: 20, poolTargetTokens: 10, journeyTokens: 1000 }
}

function settingsOf(): MemorySettings {
  return {
    ...observerSettings(200),
    compaction: { atContextTokens: 150_000, mapTokens: 2000 },
    consolidator: consolidatorOf(),
    decisionModel: { provider: "typesafe", model: "jev-1.14.0" },
  }
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

function changesOf(notice: string): number {
  const matched = CHANGES_IN_NOTICE.exec(notice)
  if (!matched) return 0
  return Number(matched[1])
}

function recordsText(databasePath: string, sessionID: string): string {
  try {
    return JSON.stringify(cycleRecordsOf(databasePath, sessionID))
  } catch (error) {
    if (error instanceof Error) return `unreadable records: ${error.message}`
    return `unreadable records: ${String(error)}`
  }
}

async function waitForConsolidation(
  server: OpencodeServer,
  conversation: Conversation,
  sessionID: string,
): Promise<string[]> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const notices = syntheticNotices(await uiSessionTranscript(server.client, sessionID))
    const saved = notices.filter((notice) => notice.startsWith(CONSOLIDATION_SAVED))
    if (saved.length > 0) return notices
    await conversation.ask(ACK)
    await delay(500)
  }
  const notices = syntheticNotices(await uiSessionTranscript(server.client, sessionID))
  throw new Error(`the session ${sessionID} consolidated no note: ${JSON.stringify(notices)}`)
}

async function noteFiles(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    const path = join(folder, entry.name)
    if (entry.isDirectory()) files.push(...(await noteFiles(path)))
    else if (entry.name.endsWith(".md") && entry.name !== "index.md") files.push(path)
  }
  return files
}

test("older observations become typed English notes, the secret stays verbatim and no journey text reaches the vault", async () => {
  const databasePath = join(await useTempFolder(), "opencode.db")
  const server = await startOpencodeServer({ databasePath })
  const fixture = await memoryFixture(server, settingsOf())
  const conversation = await startConversation(server.client, server.directory)
  const sessionID = conversation.sessionID

  await conversation.ask(RULE)
  await conversation.ask(SECRET)
  await conversation.ask(CHATTER)
  let notices: string[]
  try {
    notices = await waitForConsolidation(server, conversation, sessionID)
    const first = notices.filter((notice) => notice.startsWith(CONSOLIDATION_SAVED))[0]
    if (typeof first !== "string") throw new Error(`the session ${sessionID} showed no consolidation round`)
    expect(changesOf(first), `first round: ${first}`).toBeGreaterThan(0)
  } catch (error) {
    await conversation.close()
    await server.stop()
    let reason = "the consolidation failed without a message"
    if (error instanceof Error) reason = error.message
    throw new Error(`${reason}\ncycle records: ${recordsText(databasePath, sessionID)}`)
  }
  console.info("Consolidated", JSON.stringify(notices.filter((notice) => notice.startsWith(CONSOLIDATION_SAVED))))

  await conversation.close()
  await server.stop()
  const files = await noteFiles(fixture.vaultFolder)
  const notes = await Promise.all(files.map(async (path) => ({ path, text: await readFile(path, "utf8") })))
  console.info("Notes", JSON.stringify(notes.map((note) => note.path)))
  console.info("Records", recordsText(databasePath, sessionID))
  expect(notes.length, `cycle records: ${recordsText(databasePath, sessionID)}`).toBeGreaterThan(0)
  for (const note of notes) {
    expect(note.text).toContain("\ntype: ")
    expect(note.text).not.toContain(JOURNEY_HEADING)
    expect(note.text).not.toContain(ORIGIN_MARKS.material)
    expect(note.text).not.toContain(USER_WORDS_LEAD)
    const parts = note.path.split(/[\\/]/)
    const name = parts[parts.length - 1]
    if (typeof name !== "string") throw new Error(`the note ${note.path} has no file name`)
    expect(name).toMatch(/^[\x20-\x7E]+\.md$/)
  }
  const kept = notes.map((note) => note.text).join("\n")
  expect(kept).toContain("TARTARUGA-42")
  expect(kept.toLowerCase()).not.toContain("separador decimal")
})
