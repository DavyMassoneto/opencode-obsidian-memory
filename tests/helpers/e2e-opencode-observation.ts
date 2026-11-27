import Type from "typebox"
import { Value } from "typebox/value"

import { OBSERVER_SAVED, OBSERVER_STARTED } from "#src/opencode"
import { E2E_MODEL, E2E_PROVIDER } from "./e2e-opencode.ts"
import { nextMatchingEvent, noticeText, openEvents } from "./e2e-opencode-client.ts"
import type { MemorySettings } from "./e2e-opencode-memory.ts"
import type { Conversation, EventStream, OpencodeClient } from "./e2e-opencode-types.ts"
import { syntheticNotices, uiSessionTranscript } from "./e2e-opencode-ui.ts"

const OBSERVATION_TURNS = 6
const OBSERVATION_TIMEOUT_MS = 300_000

export const OBSERVER_HELPER_TITLE = "obsidian-memory: observe"

export const FLUSH_TURN = "Reply with only ACK and do not call any tool."

const MessagesSchema = Type.Object(
  { data: Type.Array(Type.Object({ type: Type.String() }, { additionalProperties: true })) },
  { additionalProperties: true },
)

export interface ObservationNotices {
  started: number
  saved: number
}

export function observerSettings(chunkTokens: number): MemorySettings {
  return {
    observer: { model: { provider: E2E_PROVIDER, id: E2E_MODEL }, thinking: "low", chunkTokens, concurrency: 4 },
  }
}

export function observationNoticesOf(transcript: string): ObservationNotices {
  const notices = syntheticNotices(transcript)
  return {
    started: notices.filter((notice) => notice.startsWith(OBSERVER_STARTED)).length,
    saved: notices.filter((notice) => notice.startsWith(OBSERVER_SAVED)).length,
  }
}

export async function assistantCountOf(client: OpencodeClient, sessionID: string): Promise<number> {
  const parsed = JSON.parse(await uiSessionTranscript(client, sessionID))
  if (!Value.Check(MessagesSchema, parsed)) throw new Error("the session answered an unreadable transcript")
  return parsed.data.filter((message) => message.type === "assistant").length
}

export function noticesOf(client: OpencodeClient, sessionID: string): Promise<ObservationNotices> {
  return uiSessionTranscript(client, sessionID).then(observationNoticesOf)
}

export async function waitForObservations(
  conversation: Conversation,
  client: OpencodeClient,
  sessionID: string,
  saved: number,
): Promise<ObservationNotices> {
  const events = await openEvents(client)
  try {
    let counts = await noticesOf(client, sessionID)
    if (counts.saved >= saved) return counts
    for (let turn = 0; turn < OBSERVATION_TURNS; turn += 1) {
      const pending = observerOutcome(events, sessionID)
      await conversation.ask(FLUSH_TURN)
      counts = tallyNotice(counts, await pending)
      if (counts.saved >= saved) return mergeNotices(counts, await noticesOf(client, sessionID))
    }
    return mergeNotices(counts, await noticesOf(client, sessionID))
  } finally {
    await events.close()
  }
}

async function observerOutcome(events: EventStream, sessionID: string): Promise<string | null> {
  for (;;) {
    const event = await nextMatchingEvent(
      events,
      (candidate) =>
        candidate.data.sessionID === sessionID &&
        (candidate.type === "session.execution.succeeded" || typeof noticeText(candidate) === "string"),
      OBSERVATION_TIMEOUT_MS,
      "the observer notice",
    )
    if (event.type === "session.execution.succeeded") return null
    const text = noticeText(event)
    if (typeof text !== "string") continue
    if (text.startsWith(OBSERVER_SAVED)) return text
    if (text.startsWith(OBSERVER_STARTED)) return text
  }
}

function tallyNotice(counts: ObservationNotices, text: string | null): ObservationNotices {
  if (typeof text !== "string") return counts
  if (text.startsWith(OBSERVER_SAVED)) return { started: counts.started, saved: counts.saved + 1 }
  if (text.startsWith(OBSERVER_STARTED)) return { started: counts.started + 1, saved: counts.saved }
  return counts
}

function mergeNotices(counts: ObservationNotices, delivered: ObservationNotices): ObservationNotices {
  return { started: Math.max(counts.started, delivered.started), saved: Math.max(counts.saved, delivered.saved) }
}

export async function turnsWithoutObservations(
  conversation: Conversation,
  client: OpencodeClient,
  sessionID: string,
  turns: number,
): Promise<ObservationNotices> {
  for (let turn = 0; turn < turns; turn++) await conversation.ask(FLUSH_TURN)
  return noticesOf(client, sessionID)
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

export { delay }
