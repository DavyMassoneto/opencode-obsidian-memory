import { expect, test } from "vitest"

import {
  assistantCountOf,
  delay,
  memoryFixture,
  OBSERVER_HELPER_TITLE,
  observerSettings,
  sessionTitles,
  startConversation,
  startOpencodeServer,
  turnsWithoutObservations,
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

const REVIEW_NOTE =
  "Second piece of background for the same project. The release of this change is planned for next Thursday and the " +
  "deploy has to go through release.sh, because the pipeline refuses anything else. Davy will review the pull request " +
  "on Wednesday morning. The orders page must keep working when the shop has no orders at all, showing an empty table " +
  "with the column headings, and the export must write the same semicolon separated file in that case. A previous " +
  "attempt at this feature was reverted because it exported the visible rows twice when the user clicked the button " +
  "quickly, so the new button must ignore a second click while the export is running, and the export must show a " +
  "spinner with the text Exportando in Portuguese while it runs. The customer list of the page must keep the same " +
  "pagination it has today, and the orders of a cancelled order must stay visible with their status crossed out. Do " +
  "not call any tool; reply with only OK."

const QUIET_WINDOW_MS = 8_000

test("a notice never wakes the model, and each stretch of conversation that passes the observed chunk size is observed", async () => {
  const server = await startOpencodeServer()
  await memoryFixture(server, observerSettings(200))
  const conversation = await startConversation(server.client, server.directory)

  await conversation.ask(BACKGROUND)
  const answered = await assistantCountOf(server.client, conversation.sessionID)
  await delay(QUIET_WINDOW_MS)
  expect(await assistantCountOf(server.client, conversation.sessionID)).toBe(answered)

  const observed = await waitForObservations(conversation, server.client, conversation.sessionID, 1)
  expect(observed.started).toBeGreaterThan(0)
  const settled = await turnsWithoutObservations(conversation, server.client, conversation.sessionID, 3)
  const stillQuiet = await turnsWithoutObservations(conversation, server.client, conversation.sessionID, 2)
  expect(stillQuiet).toEqual(settled)

  await conversation.ask(REVIEW_NOTE)
  const grown = await waitForObservations(conversation, server.client, conversation.sessionID, settled.saved + 1)
  expect(grown.saved).toBeGreaterThan(settled.saved)
  const settledAgain = await turnsWithoutObservations(conversation, server.client, conversation.sessionID, 3)
  const stillAgain = await turnsWithoutObservations(conversation, server.client, conversation.sessionID, 2)
  expect(stillAgain).toEqual(settledAgain)

  await conversation.close()
  expect(await sessionTitles(server.client, server.directory)).not.toContain(OBSERVER_HELPER_TITLE)
})
