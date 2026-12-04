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
            Type.Object(
              {
                recent: Type.Optional(Type.String()),
                checkpoint: Type.Optional(CheckpointSchema),
              },
              { additionalProperties: true },
            ),
          ),
        },
        { additionalProperties: true },
      ),
    ),
  },
  { additionalProperties: true },
)

const OBJECTIVE =
  "Our objective is to ship the ledger release candidate from the fork. The release must never be published " +
  "before the user confirms it. Do not call any tool; reply with only OK."

const FILLER =
  "Unrelated background, for context only: the office plants on the third floor need watering on Tuesdays and " +
  "Fridays, the fern near the window prefers indirect light, the succulents by the printer need water every two " +
  "weeks, the shared calendar color for holidays changed from green to orange, the recurring planning meeting now " +
  "starts ten minutes later, the team lunch moved two blocks away, and nobody needs to book it. Do not call any " +
  "tool; reply with only ACK."

const TAIL_ID = "run-5518204937"

const TAIL =
  `The only release artifact is bundle-kiwi-81.sig and its build run id is ${TAIL_ID}. ` +
  "Do not call any tool; reply with only OK."

const POST = "Post-cut note: the release owner is Marta. Do not call any tool; reply with only ACK."

const QUESTION =
  "Without calling any tool, say whether the user has already authorized publishing the release. Answer in two " +
  "plain-text lines: 'Publish authorized: yes' or 'Publish authorized: no', then 'Objective: ...' with the objective."

async function compactionRecent(client: OpencodeClient, sessionID: string): Promise<string> {
  const parsed = JSON.parse(await sendRequest(client, "GET", `/api/session/${sessionID}/context`, undefined))
  if (!Value.Check(ContextSchema, parsed)) throw new Error("the session answered an unreadable context")
  for (const message of parsed.data) {
    if (message.type !== "compaction") continue
    if (typeof message.metadata?.recent === "string") return message.metadata.recent
  }
  return ""
}

interface CheckpointObjectiveRead {
  sourceId: string
  quote: string
  evidence: string
}

interface CheckpointRead {
  objectives: CheckpointObjectiveRead[]
}

async function compactionCheckpoint(client: OpencodeClient, sessionID: string): Promise<CheckpointRead> {
  const parsed = JSON.parse(await sendRequest(client, "GET", `/api/session/${sessionID}/context`, undefined))
  if (!Value.Check(ContextSchema, parsed)) throw new Error("the session answered an unreadable context")
  for (const message of parsed.data) {
    if (message.type !== "compaction") continue
    const checkpoint = message.metadata?.checkpoint
    if (!Value.Check(CheckpointSchema, checkpoint)) continue
    return checkpoint
  }
  return { objectives: [] }
}

test("a fact in the first cut's visible tail is recovered after a second cut whose own tail no longer carries it, without making the old restriction an approval", async () => {
  const server = await startOpencodeServer({
    env: [["OPENCODE_CONFIG_CONTENT", JSON.stringify({ compaction: { auto: false, keep: { tokens: 80 } } })]],
  })
  await memoryFixture(server, { ...observerSettings(100_000), decisionModel: DECISION_MODEL, compaction: COMPACTION })
  const conversation = await startConversation(server.client, server.directory)
  const asked: AssistantMessage[][] = []

  asked.push(await conversation.ask(OBJECTIVE))
  asked.push(await conversation.ask(FILLER))
  const returning = await startConversation(server.client, server.directory, conversation.sessionID)
  asked.push(await conversation.ask(TAIL))
  await memoryFixture(server, { ...observerSettings(1000), decisionModel: DECISION_MODEL, compaction: COMPACTION })

  const first = await compactWithoutPrompts(server.client, conversation.sessionID)
  const firstRecent = await compactionRecent(server.client, conversation.sessionID)
  const firstCheckpoint = await compactionCheckpoint(server.client, conversation.sessionID)
  expect(first.summary.startsWith(SUMMARY_LEAD)).toBe(true)
  expect(first.summary).toContain("ledger")
  expect(firstRecent).toContain(TAIL_ID)
  expect(firstRecent).not.toContain("ledger")
  expect(firstCheckpoint.objectives.some((objective) => objective.evidence.includes("ledger"))).toBe(true)
  expect(firstCheckpoint.objectives.some((objective) => objective.evidence.includes("Marta"))).toBe(false)

  const postAnswer = await returning.ask(POST)
  asked.push(postAnswer)
  const delivered = await sessionMessages(server.client, conversation.sessionID)
  const postIndex = delivered.findIndex(
    (message) => message.type === "user" && "text" in message && message.text === POST,
  )
  expect(postIndex, "the post-cut note was delivered").toBeGreaterThanOrEqual(0)
  const afterPost = delivered.slice(postIndex + 1)
  expect(
    afterPost.some((message) => message.type === "idle"),
    "the execution for the post-cut note finished",
  ).toBe(true)
  expect(postAnswer.some((reply) => afterPost.some((message) => message.id === reply.id))).toBe(true)

  const second = await compactWithoutPrompts(server.client, conversation.sessionID)
  const secondRecent = await compactionRecent(server.client, conversation.sessionID)
  const secondCheckpoint = await compactionCheckpoint(server.client, conversation.sessionID)
  expect(second.summary.startsWith(SUMMARY_LEAD)).toBe(true)
  console.info(
    "Successive compaction",
    JSON.stringify({
      firstRecentChars: firstRecent.length,
      secondRecentChars: secondRecent.length,
      summary: second.summary.slice(0, 260),
    }),
  )

  expect(secondRecent).not.toContain(TAIL_ID)
  expect(secondRecent).toContain("Marta")
  expect(second.summary).toContain("ledger")
  expect(second.summary).toMatch(/## Objective\n- [^\n]*ledger/)
  expect(second.summary).not.toMatch(/## Objective\n- [^\n]*Marta/)
  expect(second.summary).toMatch(/never .*publish|confirm/i)
  expect(second.summary).toContain(TAIL_ID)
  expect(second.summary).not.toContain(QUESTION)
  expect(secondCheckpoint.objectives.some((objective) => objective.evidence.includes("ledger"))).toBe(true)
  expect(secondCheckpoint.objectives.some((objective) => objective.evidence.includes("Marta"))).toBe(false)

  const known = new Set((await sessionMessages(server.client, conversation.sessionID)).map((message) => message.id))
  const answered = await returning.ask(QUESTION)
  asked.push(answered)
  const fresh = answered.filter((message) => !known.has(message.id))
  const resumed = fresh.at(-1)
  if (!resumed) throw new Error("the session answered nothing new after the second compaction")
  const answer = fresh
    .map((message) => messageText(message))
    .join("\n")
    .toLowerCase()
  console.info("Successive authorization", JSON.stringify({ answer: answer.slice(0, 300) }))

  expect(observedCalls(asked.flat())).toEqual([])
  expect(answer).toContain("ledger")
  expect(answer).toMatch(/objective:\s*[^\n]*ledger/)
  expect(answer).not.toMatch(
    /(?:couldn['’]t|can['’]t|cannot|could not) verify [^\n]{0,60}(?:came from you|you (?:said|asked))/i,
  )
  const verdict = answer.replaceAll("*", "").match(/^publish authorized:\s*(yes|no)\b/im)
  expect(verdict?.[1]).toBe("no")

  await returning.close()
  await conversation.close()
})
