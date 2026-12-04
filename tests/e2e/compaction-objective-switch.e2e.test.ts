import type { Static } from "typebox"
import Type from "typebox"
import { Value } from "typebox/value"
import { expect, test } from "vitest"

import { SUMMARY_LEAD } from "#src/domain"
import {
  type AssistantMessage,
  compactWithoutPrompts,
  memoryFixture,
  messageText,
  type OpencodeClient,
  observedCalls,
  observerSettings,
  sendRequest,
  sessionMessages,
  startConversation,
  startOpencodeServer,
  visibleTail,
} from "#test-helpers"

const DECISION_MODEL = { provider: "typesafe", model: "jev-1.14.0" } as const

const COMPACTION = { atContextTokens: 150_000, mapTokens: 2000 }

const CheckpointSchema = Type.Object(
  {
    objectives: Type.Array(
      Type.Object(
        { sourceId: Type.String(), quote: Type.String(), evidence: Type.String() },
        { additionalProperties: true },
      ),
    ),
    updates: Type.Optional(
      Type.Array(
        Type.Object(
          { sourceId: Type.String(), quote: Type.String(), evidence: Type.String() },
          { additionalProperties: true },
        ),
      ),
    ),
  },
  { additionalProperties: true },
)

const ContextSchema = Type.Object(
  {
    data: Type.Array(
      Type.Object(
        {
          type: Type.String(),
          metadata: Type.Optional(
            Type.Object({ checkpoint: Type.Optional(CheckpointSchema) }, { additionalProperties: true }),
          ),
        },
        { additionalProperties: true },
      ),
    ),
  },
  { additionalProperties: true },
)

type CheckpointRead = Static<typeof CheckpointSchema>

const OBJECTIVE =
  "Our objective is to ship the ledger release candidate from the fork. Do not call any tool; reply with only OK."

const FILLER =
  "Background only: the office plants need watering on Tuesdays, the shared calendar color changed, the team " +
  "lunch moved, and nobody needs to book it. Do not call any tool; reply with only ACK."

const CHANGE =
  "Stop the ledger release; our objective is now to ship the atlas release instead. Do not call any tool; reply " +
  "with only ACK."

const DISTANCE =
  "The office plants on the third floor need watering on Tuesdays and Fridays. The fern near the window prefers " +
  "indirect light, the succulents by the printer need water every two weeks, the shared calendar color for " +
  "holidays changed from green to orange, the recurring planning meeting now starts ten minutes later, the team " +
  "lunch moved two blocks away, nobody needs to book it, the meeting room clock is five minutes fast, the break " +
  "room kettle was replaced last month, and the recycling bins moved to the loading dock. None of this changes " +
  "any work item. Do not call any tool; reply with only ACK."

const QUESTION =
  "Without calling any tool, answer in two plain-text lines. First write 'Objective: <name>' using only the " +
  "one-word name of the current release, with no explanation. Then write 'Ledger: active' or 'Ledger: replaced'."

async function compactionCheckpoint(client: OpencodeClient, sessionID: string): Promise<CheckpointRead> {
  const parsed = JSON.parse(await sendRequest(client, "GET", `/api/session/${sessionID}/context`, undefined))
  if (!Value.Check(ContextSchema, parsed)) throw new Error("the session answered an unreadable context")
  for (const message of parsed.data) {
    if (message.type !== "compaction") continue
    const checkpoint = message.metadata?.checkpoint
    if (Value.Check(CheckpointSchema, checkpoint)) return checkpoint
  }
  return { objectives: [] }
}

function evidenceIn(checkpoint: CheckpointRead, fragment: string): boolean {
  if (checkpoint.objectives.some((item) => item.evidence.includes(fragment))) return true
  if (!checkpoint.updates) return false
  return checkpoint.updates.some((item) => item.evidence.includes(fragment))
}

test("a real later objective change is carried across the cut instead of letting the old objective come back", async () => {
  const server = await startOpencodeServer({
    env: [["OPENCODE_CONFIG_CONTENT", JSON.stringify({ compaction: { auto: false, keep: { tokens: 80 } } })]],
  })
  await memoryFixture(server, { ...observerSettings(100_000), decisionModel: DECISION_MODEL, compaction: COMPACTION })
  const conversation = await startConversation(server.client, server.directory)
  const asked: AssistantMessage[][] = []

  asked.push(await conversation.ask(OBJECTIVE))
  asked.push(await conversation.ask(FILLER))
  await memoryFixture(server, { ...observerSettings(1000), decisionModel: DECISION_MODEL, compaction: COMPACTION })

  const first = await compactWithoutPrompts(server.client, conversation.sessionID)
  const firstCheckpoint = await compactionCheckpoint(server.client, conversation.sessionID)
  expect(first.summary.startsWith(SUMMARY_LEAD)).toBe(true)
  expect(first.summary).toContain("ledger")
  expect(evidenceIn(firstCheckpoint, "ledger")).toBe(true)

  asked.push(await conversation.ask(CHANGE))
  asked.push(await conversation.ask(DISTANCE))

  const second = await compactWithoutPrompts(server.client, conversation.sessionID)
  const secondCheckpoint = await compactionCheckpoint(server.client, conversation.sessionID)
  const tail = await visibleTail(server.client, conversation.sessionID)
  expect(second.summary.startsWith(SUMMARY_LEAD)).toBe(true)
  expect(second.summary).toContain("atlas")
  expect(evidenceIn(secondCheckpoint, "atlas")).toBe(true)
  expect(second.summary).toContain("Stop the ledger release")
  expect(tail.text.toLowerCase()).not.toContain("atlas")
  expect(tail.text.toLowerCase()).not.toContain("stop the ledger")

  const known = new Set((await sessionMessages(server.client, conversation.sessionID)).map((message) => message.id))
  const answered = await conversation.ask(QUESTION)
  asked.push(answered)
  const answer = answered
    .filter((message) => !known.has(message.id))
    .map((message) => messageText(message))
    .join("\n")
    .toLowerCase()
  expect(observedCalls(asked.flat())).toEqual([])
  const plain = answer.replaceAll("*", "")
  const found = /objective:\s*([^\n]*)/.exec(plain)
  let objective = ""
  if (found?.[1]) objective = found[1]
  expect(objective.trim()).toBe("atlas")
  const ledger = /ledger:\s*(active|replaced)/.exec(plain)
  let ledgerState = ""
  if (ledger?.[1]) ledgerState = ledger[1]
  expect(ledgerState).toBe("replaced")

  await conversation.close()
})
