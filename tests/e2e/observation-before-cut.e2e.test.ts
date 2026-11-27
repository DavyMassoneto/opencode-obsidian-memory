import { expect, test } from "vitest"

import { SUMMARY_LEAD } from "#src/domain"
import { COMPACTION_DETAILS_TYPE } from "#src/usecases"
import {
  firstMessageType,
  memoryFixture,
  observerSettings,
  runCompaction,
  startConversation,
  startOpencodeServer,
  turnsWithoutObservations,
  waitForCompletedCompaction,
  waitForObservations,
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

const OBSERVATION_LINE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/gm

function observationLines(summary: string): number {
  const found = summary.match(OBSERVATION_LINE)
  if (!found) return 0
  return found.length
}

test("a compaction observes the messages before its boundary that no stretch had observed yet", async () => {
  const server = await startOpencodeServer()
  await memoryFixture(server, { ...observerSettings(200), compaction: COMPACTION })
  const conversation = await startConversation(server.client, server.directory)

  await conversation.ask(BACKGROUND)
  await waitForObservations(conversation, server.client, conversation.sessionID, 1)
  const before = await turnsWithoutObservations(conversation, server.client, conversation.sessionID, 3)

  await conversation.ask(UNOBSERVED)
  await conversation.ask(SMALL_TURN)
  const unobserved = await turnsWithoutObservations(conversation, server.client, conversation.sessionID, 2)
  expect(unobserved.saved).toBe(before.saved)

  await runCompaction(server.client, conversation.sessionID)
  const [compaction] = await waitForCompletedCompaction(conversation, server.client, conversation.sessionID, 1)
  if (!compaction) throw new Error("the compaction never completed")
  expect(compaction.summary.startsWith(SUMMARY_LEAD)).toBe(true)
  expect(compaction.pluginType).toBe(COMPACTION_DETAILS_TYPE)
  expect(observationLines(compaction.summary)).toBeGreaterThanOrEqual(2)

  const after = await turnsWithoutObservations(conversation, server.client, conversation.sessionID, 2)
  expect(after.saved).toBe(before.saved + 1)
  expect(await firstMessageType(server.client, conversation.sessionID)).toBe("compaction")
  console.info(
    "Summary",
    JSON.stringify({ observations: observationLines(compaction.summary), summary: compaction.summary.slice(0, 200) }),
  )

  await conversation.close()
})
