import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"

import Type from "typebox"
import { Value } from "typebox/value"

import { recordingPath } from "./e2e-compaction-continuity.ts"
import { nextMatchingEvent, openEvents, sendRequest } from "./e2e-opencode-client.ts"
import { compactionsOf, type ObservedCompaction, runCompaction } from "./e2e-opencode-compaction.ts"
import { AssistantMessageSchema } from "./e2e-opencode-schemas.ts"
import { messageText, sessionMessages, toolParts } from "./e2e-opencode-session.ts"
import type { Conversation, OpencodeClient } from "./e2e-opencode-types.ts"

const COMPACTION_WAIT_MS = 180_000
const RECORDING_SHA256 = "a1c208a671719f722aafaefcc82aedf1f10a317a94f835d535def67c0cf0275c"

const OPENING_TURN = "Reply with only ACK and do not call any tool."

export async function recordingDigest(): Promise<string> {
  const bytes = await readFile(recordingPath())
  const digest = createHash("sha256").update(bytes).digest("hex")
  if (digest !== RECORDING_SHA256) throw new Error("the compaction replay is not the recording used for the baseline")
  return digest
}

const IdleSchema = Type.Object({ type: Type.Literal("idle"), outcome: Type.String() }, { additionalProperties: true })

const ContextSchema = Type.Object(
  { data: Type.Array(Type.Object({ type: Type.String() }, { additionalProperties: true })) },
  { additionalProperties: true },
)

const CompactionContextSchema = Type.Object(
  {
    type: Type.Literal("compaction"),
    metadata: Type.Optional(Type.Object({ recent: Type.Optional(Type.String()) }, { additionalProperties: true })),
  },
  { additionalProperties: true },
)

const TextContextSchema = Type.Object({ text: Type.String() }, { additionalProperties: true })

export async function openingTurn(
  conversation: Conversation,
  client: OpencodeClient,
  knownMessageIds: ReadonlySet<string>,
): Promise<string> {
  const answered = await conversation.ask(OPENING_TURN)
  const turn = (await sessionMessages(client, conversation.sessionID)).filter(
    (message) => !knownMessageIds.has(message.id),
  )
  const fresh = answered.filter((message) => !knownMessageIds.has(message.id))
  const texts = fresh.map(messageText).filter((text) => text.trim().length > 0)
  const tools = fresh.flatMap(toolParts).length
  const [only] = texts
  const onlyAck = texts.length === 1 && typeof only === "string" && /^\s*ACK\s*$/i.test(only)
  const lastIdle = turn.findLast((message) => Value.Check(IdleSchema, message))
  let succeeded = false
  if (lastIdle && Value.Check(IdleSchema, lastIdle)) succeeded = lastIdle.outcome === "succeeded"
  if (succeeded && onlyAck && tools === 0) return texts.join("\n")
  throw new Error(
    `the opening turn did not finish well: succeeded ${succeeded}; texts ${texts.length}; tool parts ${tools}`,
  )
}

interface VisibleTail {
  readonly text: string
  readonly recentChars: number
  readonly messagesAfterCompaction: number
}

export async function visibleTail(client: OpencodeClient, sessionID: string): Promise<VisibleTail> {
  const parsed = JSON.parse(await sendRequest(client, "GET", `/api/session/${sessionID}/context`, undefined))
  if (!Value.Check(ContextSchema, parsed)) throw new Error("the session answered an unreadable context")
  const texts: string[] = []
  let recentChars = 0
  let after = 0
  for (const message of parsed.data) {
    if (Value.Check(CompactionContextSchema, message)) {
      const recent = message.metadata?.recent
      if (typeof recent === "string") {
        texts.push(recent)
        recentChars += recent.length
      }
      continue
    }
    after += 1
    if (Value.Check(AssistantMessageSchema, message)) texts.push(messageText(message))
    else if (Value.Check(TextContextSchema, message)) texts.push(message.text)
  }
  return { text: texts.join("\n"), recentChars, messagesAfterCompaction: after }
}

export async function compactWithoutPrompts(client: OpencodeClient, sessionID: string): Promise<ObservedCompaction> {
  const events = await openEvents(client)
  try {
    const known = new Set((await compactionsOf(client, sessionID)).map((compaction) => compaction.id))
    await runCompaction(client, sessionID)
    const deadline = Date.now() + COMPACTION_WAIT_MS
    for (;;) {
      const completed = (await compactionsOf(client, sessionID)).filter(
        (compaction) => compaction.status === "completed" && !known.has(compaction.id),
      )
      const [first] = completed
      if (first) return first
      try {
        await nextMatchingEvent(
          events,
          (event) => event.data.sessionID === sessionID && event.type.startsWith("session.compaction."),
          deadline - Date.now(),
          "the compaction to end",
        )
      } catch (failure) {
        const states = (await compactionsOf(client, sessionID)).map((compaction) => compaction.status)
        throw new Error(`no completed compaction; statuses [${states.join(",")}]`, { cause: failure })
      }
    }
  } finally {
    await events.close()
  }
}
