import Type from "typebox"
import { Value } from "typebox/value"

import { nextMatchingEvent, noticeText, openEvents, sendRequest } from "./e2e-opencode-client.ts"
import { FLUSH_TURN } from "./e2e-opencode-observation.ts"
import type { Conversation, OpencodeClient, OpencodeEvent } from "./e2e-opencode-types.ts"
import { uiSessionTranscript } from "./e2e-opencode-ui.ts"

const COMPACTION_WAIT_MS = 180_000

const CompactionMetadataSchema = Type.Object(
  {
    keepID: Type.Optional(Type.String()),
    boundary: Type.Optional(Type.Union([Type.String(), Type.Null()])),
    type: Type.Optional(Type.String()),
  },
  { additionalProperties: true },
)

const CompactionMessageSchema = Type.Object(
  {
    type: Type.Literal("compaction"),
    id: Type.String(),
    status: Type.String(),
    summary: Type.Optional(Type.String()),
    metadata: Type.Optional(CompactionMetadataSchema),
  },
  { additionalProperties: true },
)

const MessagesSchema = Type.Object(
  { data: Type.Array(Type.Object({ type: Type.String() }, { additionalProperties: true })) },
  { additionalProperties: true },
)

export interface ObservedCompaction {
  id: string
  status: string
  summary: string
  keepID: string | undefined
  boundary: string | null | undefined
  pluginType: string | undefined
}

export async function compactionsOf(client: OpencodeClient, sessionID: string): Promise<ObservedCompaction[]> {
  const parsed = JSON.parse(await uiSessionTranscript(client, sessionID))
  if (!Value.Check(MessagesSchema, parsed)) throw new Error("the session answered an unreadable transcript")
  const compactions: ObservedCompaction[] = []
  for (const message of parsed.data) {
    if (!Value.Check(CompactionMessageSchema, message)) continue
    let summary = ""
    if (typeof message.summary === "string") summary = message.summary
    compactions.push({
      id: message.id,
      status: message.status,
      summary,
      keepID: message.metadata?.keepID,
      boundary: message.metadata?.boundary,
      pluginType: message.metadata?.type,
    })
  }
  return compactions
}

export async function waitForCompletedCompaction(
  conversation: Conversation,
  client: OpencodeClient,
  sessionID: string,
  count: number,
): Promise<ObservedCompaction[]> {
  const events = await openEvents(client)
  try {
    const known = await completedCompactions(client, sessionID)
    if (known.length >= count) return known
    await conversation.ask(FLUSH_TURN)
    const nudged = await completedCompactions(client, sessionID)
    if (nudged.length >= count) return nudged
    const deadline = Date.now() + COMPACTION_WAIT_MS
    for (;;) {
      const event = await nextMatchingEvent(
        events,
        (candidate) => concernsSession(candidate, sessionID),
        deadline - Date.now(),
        `${count} completed compaction(s)`,
      )
      if (event.type !== "session.compaction.ended") continue
      const completed = await completedCompactions(client, sessionID)
      if (completed.length >= count) return completed
    }
  } finally {
    await events.close()
  }
}

function concernsSession(event: OpencodeEvent, sessionID: string): boolean {
  if (event.data.sessionID !== sessionID) return false
  if (event.type.startsWith("session.compaction.")) return true
  if (event.type === "session.execution.succeeded") return true
  if (event.type === "session.inbox.delivered") return true
  const text = noticeText(event)
  return typeof text === "string"
}

function completedCompactions(client: OpencodeClient, sessionID: string): Promise<ObservedCompaction[]> {
  return compactionsOf(client, sessionID).then((compactions) =>
    compactions.filter((compaction) => compaction.status === "completed"),
  )
}

export function runCompaction(client: OpencodeClient, sessionID: string): Promise<string> {
  return sendRequest(client, "POST", `/api/session/${sessionID}/compact`, JSON.stringify({}))
}

export async function firstMessageType(client: OpencodeClient, sessionID: string): Promise<string> {
  const text = await sendRequest(client, "GET", `/api/session/${sessionID}/context`, undefined)
  const parsed = JSON.parse(text)
  if (!Value.Check(MessagesSchema, parsed)) throw new Error("the session answered an unreadable context")
  const [first] = parsed.data
  if (!first) return "none"
  return first.type
}
