import { expect, test } from "vitest"

import { SUMMARY_LEAD } from "#src/domain"
import { COMPACTION_DETAILS_TYPE } from "#src/usecases"
import {
  compactWithoutPrompts,
  firstMessageType,
  memoryFixture,
  observerSettings,
  startConversation,
  startOpencodeServer,
  syntheticNotices,
  turnsWithoutObservations,
  uiSessionTranscript,
} from "#test-helpers"

const BACKGROUND =
  "Background on the orders page for this project, so that you know it. The orders page lives in " +
  "src/orders/OrdersPage.tsx and lists every order of the shop with its customer, its total and its status. Today it " +
  "has a button that exports the visible rows to a CSV file, and the export is written in src/orders/export.ts by a " +
  "function called exportOrdersCsv. The shop owner, Marta, asked for a second button next to it that exports all the " +
  "orders instead of only the visible ones. Marta also decided that CSV files must use a semicolon as the separator, " +
  "because her spreadsheet program is set to the Brazilian locale. The tests for the export live in " +
  "tests/orders/export.test.ts. Do not call any tool; reply with only OK."

const UNOBSERVED =
  "A detail that arrived after the first stretch and is still under one observation chunk. The release is planned for " +
  "next Thursday and the deploy has to go through release.sh because the pipeline refuses anything else. Davy reviews " +
  "the pull request on Wednesday morning. Do not call any tool; reply with only OK."

const SMALL_TURN = "Reply with only ACK and do not call any tool."

const COMPACTION = { atContextTokens: 150_000, mapTokens: 2000 }

const NO_OBSERVATION_CHUNK = 100_000

test("a compaction observes the messages before its boundary that no stretch had observed yet", async () => {
  const server = await startOpencodeServer()
  await memoryFixture(server, { ...observerSettings(NO_OBSERVATION_CHUNK), compaction: COMPACTION })
  const conversation = await startConversation(server.client, server.directory)

  await conversation.ask(BACKGROUND)
  const before = await turnsWithoutObservations(conversation, server.client, conversation.sessionID, 1)
  expect(before.saved).toBe(0)

  await conversation.ask(UNOBSERVED)
  await conversation.ask(SMALL_TURN)
  const unobserved = await turnsWithoutObservations(conversation, server.client, conversation.sessionID, 2)
  expect(unobserved.saved).toBe(0)

  const compaction = await compactWithoutPrompts(server.client, conversation.sessionID)
  const notices = syntheticNotices(await uiSessionTranscript(server.client, conversation.sessionID))
  expect(compaction.summary.startsWith(SUMMARY_LEAD), notices.join("\n")).toBe(true)
  expect(compaction.pluginType).toBe(COMPACTION_DETAILS_TYPE)
  expect(compaction.summary).toContain("release.sh")
  expect(compaction.summary).toMatch(/Wednesday/i)

  const after = await turnsWithoutObservations(conversation, server.client, conversation.sessionID, 2)
  console.info("Notices", JSON.stringify({ unobserved, after, summary: compaction.summary.slice(0, 200) }))
  expect(after.saved).toBeGreaterThan(unobserved.saved)
  expect(await firstMessageType(server.client, conversation.sessionID)).toBe("compaction")

  await conversation.close()
})
