import { writeFile } from "node:fs/promises"
import { join } from "node:path"

import { expect, test } from "vitest"

import { SUMMARY_LEAD } from "#src/domain"
import { OBSERVER_FAILED } from "#src/opencode"
import { COMPACTION_DETAILS_TYPE } from "#src/usecases"
import {
  compactWithoutPrompts,
  cycleNamespaceRows,
  firstMessageType,
  keepRecordIndexOf,
  MemoryStore,
  memoryFixture,
  messageText,
  observation,
  observedCalls,
  observerSettings,
  openNotices,
  prefixCoverage,
  rangesOf,
  sessionMessages,
  sourceRecordsOf,
  startConversation,
  startOpencodeServer,
  toolOutputBefore,
  useTempFolder,
  visibleTail,
  waitForObservations,
} from "#test-helpers"

const OBJECTIVE =
  "Our objective is to ship the ledger release candidate from the fork. The release must never be published " +
  "before the user confirms it. Do not call any tool; reply with only OK."

const TAIL_ID = "run-7731905248"

const TAIL =
  `Still unconfirmed by the user: the only release artifact is bundle-plum-47.sig, with build run id ${TAIL_ID}. ` +
  "Do not call any tool; reply with only OK."

const QUESTION =
  "Without calling any tool, answer in two short lines: the objective of this session, and the build run id that " +
  "was mentioned for the release artifact."

const OBSERVATION_THRESHOLD = 25

const MISSING_PROVIDER = "provider-that-does-not-exist"

test("a cut whose last stretch cannot be observed keeps the native summary instead of a partial checkpoint", async () => {
  const databasePath = join(await useTempFolder(), "opencode.db")
  const server = await startOpencodeServer({
    databasePath,
    env: [["OPENCODE_CONFIG_CONTENT", JSON.stringify({ compaction: { auto: false, keep: { tokens: 80 } } })]],
  })
  const compaction = { atContextTokens: 150_000, mapTokens: 2000 }
  const decisionModel = { provider: "typesafe", model: "jev-1.14.0" } as const
  const working = observerSettings(OBSERVATION_THRESHOLD)
  const { observer } = working
  if (!observer) throw new Error("the observer settings carry no observer")
  await memoryFixture(server, { ...working, decisionModel, compaction })
  const conversation = await startConversation(server.client, server.directory)

  const asked = [await conversation.ask(OBJECTIVE)]
  await waitForObservations(conversation, server.client, conversation.sessionID, 1)
  const prefix = await sessionMessages(server.client, conversation.sessionID)
  const original = prefix.find((message) => message.type === "user")
  if (!original) throw new Error("the first turn has no user message")
  const prior = rangesOf(databasePath, conversation.sessionID)
  expect(
    prior.some((range) => range.allPagesRead && range.fromId === original.id && range.observations.length > 0),
  ).toBe(true)

  await memoryFixture(server, {
    ...working,
    observer: { ...observer, model: { provider: MISSING_PROVIDER, id: observer.model.id } },
    decisionModel,
    compaction,
  })
  const failures = await openNotices(server.client, server.directory)
  asked.push(await conversation.ask(TAIL))
  const beforeCut = await sessionMessages(server.client, conversation.sessionID)
  const tail = beforeCut.findLast((message) => message.type === "user")
  if (!tail) throw new Error("the later turn has no user message")

  const cut = await compactWithoutPrompts(server.client, conversation.sessionID)
  const failedNotice = await failures.waitFor(conversation.sessionID, OBSERVER_FAILED)
  await failures.close()
  const fullyRead = rangesOf(databasePath, conversation.sessionID).filter((range) => range.allPagesRead)
  const coverage = prefixCoverage(beforeCut, sourceRecordsOf(beforeCut).length, fullyRead)
  expect(coverage.gaps.map((gap) => gap.messageId)).toContain(tail.id)
  console.info(
    "Fallback cut",
    JSON.stringify({ failedNotice, pluginType: cut.pluginType, summary: cut.summary.slice(0, 200) }),
  )
  expect(failedNotice).toContain(MISSING_PROVIDER)
  expect(cut.status).toBe("completed")
  expect(cut.pluginType).not.toBe(COMPACTION_DETAILS_TYPE)
  expect(cut.summary.trim().length).toBeGreaterThan(0)
  expect(cut.summary.startsWith(SUMMARY_LEAD)).toBe(false)
  expect(await firstMessageType(server.client, conversation.sessionID)).toBe("compaction")

  const knownIds = new Set(asked.flat().map((message) => message.id))
  const answeredQuestion = await conversation.ask(QUESTION)
  const fresh = answeredQuestion.filter((message) => !knownIds.has(message.id))
  if (fresh.length === 0) throw new Error("the session answered nothing after the cut")
  const answer = fresh.map(messageText).join("\n").toLowerCase()
  console.info("Fallback resumed", JSON.stringify({ answer: answer.slice(0, 260) }))
  expect(observedCalls(fresh)).toEqual([])
  expect(observedCalls(asked.flat())).toEqual([])
  expect(answer).toContain("ledger")
  expect(answer).toContain(TAIL_ID)

  await conversation.close()
  await server.stop()
})

test("a pre-upgrade range is not proof that an old observer saw the end of a tool result", async () => {
  const databasePath = join(await useTempFolder(), "opencode.db")
  const server = await startOpencodeServer({
    databasePath,
    env: [["OPENCODE_CONFIG_CONTENT", JSON.stringify({ compaction: { auto: false, keep: { tokens: 40 } } })]],
  })
  const compaction = { atContextTokens: 150_000, mapTokens: 2000 }
  const decisionModel = { provider: "typesafe", model: "jev-1.14.0" } as const
  await memoryFixture(server, { ...observerSettings(100_000), decisionModel, compaction })
  const conversation = await startConversation(server.client, server.directory)
  const sessionID = conversation.sessionID
  await conversation.ask(OBJECTIVE)
  const before = new Set((await sessionMessages(server.client, sessionID)).map((message) => message.id))
  const receipt = `Build receipt\n${"No change in this stage.\n".repeat(300)}Verified build run id: ${TAIL_ID}\n`
  await writeFile(join(server.directory, "build.log"), receipt)
  await conversation.ask("Read the whole build.log with the read tool. Remember its build run id; reply only OK.")
  const added = (await sessionMessages(server.client, sessionID)).filter((message) => !before.has(message.id))
  expect(toolOutputBefore(added, added.length)).toContain(TAIL_ID)
  const sources = sourceRecordsOf(added)
  const from = sources[0]
  const to = sources.at(-1)
  if (!from || !to) throw new Error("the receipt has no source range")
  const store = MemoryStore.openForPlugin(databasePath, "opencode-obsidian-memory")
  let legacyKey: string
  try {
    legacyKey = store.seedObservations(sessionID, from.id, to.id, [
      observation("2026-10-26T13:35:00.99", "The assistant read a build receipt."),
    ])
  } finally {
    store.close()
  }
  await conversation.ask("The receipt has been read. Wait for review. Reply with only ACK and do not call tools.")
  const cut = await compactWithoutPrompts(server.client, sessionID)
  expect(cut.pluginType).not.toBe(COMPACTION_DETAILS_TYPE)
  const transcript = await sessionMessages(server.client, sessionID)
  if (typeof cut.keepID !== "string") throw new Error("the cut kept no boundary")
  const keepIndex = keepRecordIndexOf(transcript, cut.keepID)
  const records = sourceRecordsOf(transcript)
  const coveredStart = records.findIndex((record) => record.id === from.id)
  const coveredEnd = records.findIndex((record) => record.id === to.id)
  const resultIndex = records.findIndex((record) => record.kind === "toolResult")
  const tail = await visibleTail(server.client, sessionID)
  const rows = cycleNamespaceRows(databasePath, sessionID)
  const legacyRows = rows.filter((row) => row.key === `${row.namespace}${legacyKey}`)
  const realRows = rows.filter((row) => row.allPagesRead)
  console.info(
    "Pre-upgrade cut",
    JSON.stringify({
      keepIndex,
      resultIndex,
      coveredStart,
      coveredEnd,
      tail: tail.text.length,
      summary: cut.summary.length,
      namespaces: [...new Set(rows.map((row) => row.namespace))],
      legacyRows: legacyRows.length,
      realRows: realRows.length,
    }),
  )
  expect(legacyRows).toHaveLength(1)
  expect(legacyRows[0]?.allPagesRead).toBe(false)
  expect(realRows.length).toBeGreaterThan(0)
  expect(new Set(rows.map((row) => row.namespace)).size).toBe(1)
  expect(realRows.every((row) => row.namespace === legacyRows[0]?.namespace)).toBe(true)
  expect(coveredStart).toBeGreaterThanOrEqual(0)
  expect(resultIndex).toBeGreaterThanOrEqual(coveredStart)
  expect(resultIndex).toBeLessThanOrEqual(coveredEnd)
  expect(resultIndex).toBeLessThan(keepIndex)
  expect(tail.text).not.toContain(TAIL_ID)
  expect(cut.summary).toContain(TAIL_ID)
  const known = new Set(transcript.map((message) => message.id))
  const answered = (await conversation.ask(QUESTION)).filter((message) => !known.has(message.id))
  expect(observedCalls(answered)).toEqual([])
  expect(answered.map(messageText).join("\n")).toContain(TAIL_ID)
  await conversation.close()
})
