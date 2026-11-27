import { expect, test } from "vitest"

import { SUMMARY_LEAD } from "#src/domain"
import { COMPACTION_DETAILS_TYPE } from "#src/usecases"
import {
  firstMessageType,
  memoryFixture,
  messageText,
  OBSERVER_HELPER_TITLE,
  observerSettings,
  runCompaction,
  sessionTitles,
  startConversation,
  startOpencodeServer,
  waitForCompletedCompaction,
  waitForObservations,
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

const AFTER = "Reply with only WORD and do not call any tool."

const COMPACTION = { atContextTokens: 300, mapTokens: 2000 }

const MANUAL_COMPACTION = { atContextTokens: 150_000, mapTokens: 2000 }

function observationSettings() {
  return { ...observerSettings(200), compaction: COMPACTION }
}

test("a compaction the plugin asks for stores its summary, built from the messages before the cut", async () => {
  const server = await startOpencodeServer()
  await memoryFixture(server, observationSettings())
  const conversation = await startConversation(server.client, server.directory)

  await conversation.ask(BACKGROUND)
  await waitForObservations(conversation, server.client, conversation.sessionID, 1)

  const [compaction] = await waitForCompletedCompaction(conversation, server.client, conversation.sessionID, 1)
  if (!compaction) throw new Error("the plugin never compacted the session")
  expect(compaction.summary.startsWith(SUMMARY_LEAD)).toBe(true)
  expect(compaction.summary).toContain("## Observations")
  expect(compaction.pluginType).toBe(COMPACTION_DETAILS_TYPE)
  console.info("Compaction", JSON.stringify({ keepID: compaction.keepID, summary: compaction.summary.slice(0, 160) }))

  const answered = await conversation.ask(AFTER)
  const last = answered.at(-1)
  if (!last) throw new Error("the session answered nothing after the compaction")
  expect(messageText(last).trim().length).toBeGreaterThan(0)
  expect(await firstMessageType(server.client, conversation.sessionID)).toBe("compaction")

  await conversation.close()
  expect(await sessionTitles(server.client, server.directory)).not.toContain(OBSERVER_HELPER_TITLE)
})

test("a compaction the user asks for with /compact stores the plugin's summary too", async () => {
  const server = await startOpencodeServer({
    env: [["OPENCODE_CONFIG_CONTENT", JSON.stringify({ compaction: { auto: false } })]],
  })
  await memoryFixture(server, observationSettings())
  const conversation = await startConversation(server.client, server.directory)

  await conversation.ask(BACKGROUND)
  await waitForObservations(conversation, server.client, conversation.sessionID, 1)

  await runCompaction(server.client, conversation.sessionID)
  const [compaction] = await waitForCompletedCompaction(conversation, server.client, conversation.sessionID, 1)
  if (!compaction) throw new Error("the user's compaction never completed")
  expect(compaction.summary.startsWith(SUMMARY_LEAD)).toBe(true)
  expect(compaction.summary).toContain("## Observations")
  expect(compaction.pluginType).toBe(COMPACTION_DETAILS_TYPE)
  console.info("Compaction", JSON.stringify({ keepID: compaction.keepID, summary: compaction.summary.slice(0, 160) }))

  await conversation.close()
  expect(await sessionTitles(server.client, server.directory)).not.toContain(OBSERVER_HELPER_TITLE)
})

test("a compaction whose boundary OpenCode chooses itself keeps the plugin's summary", async () => {
  const server = await startOpencodeServer({
    env: [["OPENCODE_CONFIG_CONTENT", JSON.stringify({ compaction: { keep: { tokens: 40 } } })]],
  })
  await memoryFixture(server, { ...observerSettings(200), compaction: MANUAL_COMPACTION })
  const conversation = await startConversation(server.client, server.directory)

  await conversation.ask(BACKGROUND)
  await waitForObservations(conversation, server.client, conversation.sessionID, 1)

  await runCompaction(server.client, conversation.sessionID)
  const [compaction] = await waitForCompletedCompaction(conversation, server.client, conversation.sessionID, 1)
  if (!compaction) throw new Error("the compaction never completed")
  expect(compaction.pluginType).toBe(COMPACTION_DETAILS_TYPE)
  expect(compaction.summary.startsWith(SUMMARY_LEAD)).toBe(true)
  expect(compaction.summary).toContain("## Observations")
  console.info(
    "Compaction",
    JSON.stringify({ boundary: compaction.boundary, summary: compaction.summary.slice(0, 160) }),
  )

  await conversation.close()
})
