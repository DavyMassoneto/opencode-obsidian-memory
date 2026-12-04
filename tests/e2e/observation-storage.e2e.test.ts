import { join } from "node:path"

import Type from "typebox"
import { Value } from "typebox/value"
import { expect, test } from "vitest"

import { type ObservationsRecorded, ObservationsRecordedSchema } from "#src/domain"
import { OBSERVER_SAVED } from "#src/opencode"
import {
  CHUNK_TEXT,
  MemoryStore,
  memoryFixture,
  observation,
  observerSettings,
  openNotices,
  sendRequest,
  sessionMessages,
  startConversation,
  startOpencodeServer,
  useTempFolder,
} from "#test-helpers"

const HISTORICAL_ID = "2026-10-26T13:35:00.99"
const HISTORICAL_CONTENT = "User keeps the historical ledger entry stored on the second page."

const StoredObservationsSchema = Type.Object({
  type: Type.Literal("observations"),
  data: ObservationsRecordedSchema,
})

interface ValueRow {
  readonly key: string
  readonly value: string
}

function sequenceOf(key: string): number {
  const last = key.split("/").at(-1)
  if (typeof last !== "string") throw new Error(`the cycle key ${key} has no last segment`)
  const parsed = Number.parseInt(last, 10)
  if (Number.isNaN(parsed)) throw new Error(`the cycle key ${key} carries no sequence`)
  return parsed
}

function recordedOf(row: ValueRow): ObservationsRecorded {
  const parsed = JSON.parse(row.value)
  if (!Value.Check(StoredObservationsSchema, parsed)) {
    throw new Error(`the cycle row ${row.key} is not a recorded observations envelope`)
  }
  return parsed.data
}

function observationIdsOf(row: ValueRow): string[] {
  return recordedOf(row).observations.map((item) => item.id)
}

test("a cycle ledger past the first storage page keeps the records after it and appends after the highest", async () => {
  const databasePath = join(await useTempFolder(), "opencode.db")
  const started = await startOpencodeServer({ databasePath })
  await memoryFixture(started, {
    ...observerSettings(200),
    decisionModel: { provider: "typesafe", model: "jev-1.14.0" },
  })
  const conversation = await startConversation(started.client, started.directory)
  const notices = await openNotices(started.client, started.directory)
  const firstSave = notices.waitFor(conversation.sessionID, OBSERVER_SAVED)
  await conversation.ask(CHUNK_TEXT)
  await firstSave
  await notices.close()

  const messages = await sessionMessages(started.client, conversation.sessionID)
  const [firstMessage] = messages
  const lastMessage = messages.at(-1)
  if (!firstMessage || !lastMessage) throw new Error("the first turn left no messages")
  const oldIds = new Set(messages.map((message) => message.id))

  const seed = MemoryStore.open(databasePath, conversation.sessionID)
  const firstSequence = seed.nextSequence(conversation.sessionID)
  const coverageSequence = Math.max(120, firstSequence + 100)
  for (let sequence = firstSequence; sequence < coverageSequence; sequence += 1) {
    const filler = { type: "diagnostic", data: { source: "seed", status: "ok", length: 0, head: "", tail: "" } }
    seed.append(conversation.sessionID, sequence, JSON.stringify(filler))
  }
  const coverage = {
    fromId: firstMessage.id,
    coversUpToId: lastMessage.id,
    observations: [observation(HISTORICAL_ID, HISTORICAL_CONTENT)],
  }
  seed.append(conversation.sessionID, coverageSequence, JSON.stringify({ type: "observations", data: coverage }))
  const seededRows = seed.values(conversation.sessionID)
  const row101Before = seededRows.find((row) => sequenceOf(row.key) === 101)
  if (!row101Before) throw new Error("the seed left no cycle row 101")

  const triggerNotices = await openNotices(started.client, started.directory)
  const sending = sendRequest(
    started.client,
    "POST",
    `/api/session/${conversation.sessionID}/prompt`,
    JSON.stringify({ text: CHUNK_TEXT }),
  )
  void sending.catch(() => undefined)
  await triggerNotices.waitFor(conversation.sessionID, OBSERVER_SAVED)
  const rows = seed.values(conversation.sessionID)
  await triggerNotices.close()
  seed.close()
  await conversation.close()
  await started.stop()

  const previous = rows.filter((row) => sequenceOf(row.key) <= coverageSequence)
  expect(previous).toEqual(seededRows)

  const row101After = rows.find((row) => sequenceOf(row.key) === 101)
  expect(row101After).toEqual(row101Before)

  const historical = rows.find((row) => sequenceOf(row.key) === coverageSequence)
  expect(historical?.type).toBe("observations")
  if (!historical) throw new Error("the historical record stored after the first page disappeared")
  expect(observationIdsOf(historical)).toContain(HISTORICAL_ID)

  const added = rows.filter((row) => sequenceOf(row.key) > coverageSequence && row.type === "observations")
  expect(added.length).toBeGreaterThan(0)
  for (const row of added) {
    expect(sequenceOf(row.key)).toBeGreaterThan(coverageSequence)
    expect(oldIds.has(recordedOf(row).fromId)).toBe(false)
  }
})
