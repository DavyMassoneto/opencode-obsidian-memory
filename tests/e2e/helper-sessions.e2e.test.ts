import { join } from "node:path"

import { expect, test } from "vitest"

import type { Conversation } from "#test-helpers"
import {
  FLUSH_TURN,
  listedSessions,
  memoryFixture,
  OBSERVER_HELPER_TITLE,
  observerSettings,
  startConversation,
  startOpencodeServer,
  useTempFolder,
  waitForHelperSighting,
  waitForPlugin,
} from "#test-helpers"

const BACKGROUND =
  "Background on the orders page for this project, so that you know it. The orders page lives in " +
  "src/orders/OrdersPage.tsx and lists every order of the shop with its customer, its total and its status. Today it " +
  "has a button that exports the visible rows to a CSV file, and the export is written in src/orders/export.ts by a " +
  "function called exportOrdersCsv. The shop owner, Marta, asked for a second button next to it that exports all the " +
  "orders instead of only the visible ones. Marta also decided that CSV files must use a semicolon as the separator, " +
  "because her spreadsheet program is set to the Brazilian locale, and that the new button must read Exportar tudo in " +
  "the interface even though the rest of it is in English. The tests for the export live in " +
  "tests/orders/export.test.ts and there are 214 tests in the whole project, all passing today. Davy wants the export " +
  "function to stream the rows instead of building the whole file in memory, since the shop has 80000 orders. Do not " +
  "call any tool; reply with only OK."

const HELPER_TIMEOUT_MS = 300_000

const FLUSH_TURNS = 4

test("a helper session runs as a child of its conversation and never appears in the root list", async () => {
  const server = await startOpencodeServer()
  await memoryFixture(server, observerSettings(200))
  const conversation = await startConversation(server.client, server.directory)
  const turns = settled(runTurns(conversation))
  try {
    const sighting = await waitForHelperSighting(server.client, server.directory, HELPER_TIMEOUT_MS)
    expect(sighting.helper.title).toBe(OBSERVER_HELPER_TITLE)
    expect(sighting.helper.parentID).toBe(conversation.sessionID)
    expect(sighting.roots.map((session) => session.id)).toContain(conversation.sessionID)
    expect(sighting.roots.map((session) => session.id)).not.toContain(sighting.helper.id)
    expect(sighting.roots.map((session) => session.title)).not.toContain(OBSERVER_HELPER_TITLE)
  } finally {
    await turns
    await conversation.close()
  }
})

test("a helper session left by a killed server is removed when the plugin starts again", async () => {
  const databasePath = join(await useTempFolder(), "opencode.db")
  const started = await startOpencodeServer({ databasePath })
  await memoryFixture(started, observerSettings(200))
  const conversation = await startConversation(started.client, started.directory)
  const turns = settled(runTurns(conversation))
  const sighting = await waitForHelperSighting(started.client, started.directory, HELPER_TIMEOUT_MS)
  await started.stop()
  await turns

  const restarted = await startOpencodeServer({ home: started.home, directory: started.directory, databasePath })
  await waitForPlugin(restarted.client, restarted.directory, "opencode-obsidian-memory")
  const remaining = await listedSessions(restarted.client, restarted.directory)
  expect(remaining.map((session) => session.id)).not.toContain(sighting.helper.id)
  expect(remaining.map((session) => session.title)).not.toContain(OBSERVER_HELPER_TITLE)
  expect(remaining.map((session) => session.id)).toContain(conversation.sessionID)
})

function runTurns(conversation: Conversation): Promise<void> {
  return (async () => {
    await conversation.ask(BACKGROUND)
    for (let turn = 0; turn < FLUSH_TURNS; turn += 1) await conversation.ask(FLUSH_TURN)
  })()
}

function settled(turns: Promise<void>): Promise<void> {
  return turns.then(
    () => undefined,
    () => undefined,
  )
}
