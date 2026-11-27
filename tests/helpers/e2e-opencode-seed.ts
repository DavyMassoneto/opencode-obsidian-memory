import type { ObservationsConsolidated, RectifiedObservation, StoredObservation } from "#src/domain"
import { CONSOLIDATION_STARTED } from "#src/opencode"
import { startOpencodeServer } from "./e2e-opencode.ts"
import { nextMatchingEvent, noticeText, openEvents } from "./e2e-opencode-client.ts"
import { FLUSH_TURN } from "./e2e-opencode-observation.ts"
import { startConversation } from "./e2e-opencode-session.ts"
import { MemoryStore } from "./e2e-opencode-store.ts"
import type { Conversation, EventStream, OpencodeClient, OpencodeServer } from "./e2e-opencode-types.ts"

const CYCLE_TIMEOUT_MS = 300_000
const NOTICE_TURNS = 20

const FILLER =
  "Background on the orders page of this project, kept only so that the memory cycle has one whole chunk to read here."

export const CHUNK_TEXT = `${Array.from({ length: 40 }, () => FILLER).join(" ")} Reply with only OK and do not call any tool.`

export interface SeededRecord {
  readonly fromId: string
  readonly coversUpToId: string
  readonly observations: readonly StoredObservation[]
}

export interface SeededCycle {
  readonly server: OpencodeServer
  readonly conversation: Conversation
  readonly recordId: string
}

export async function seededCycle(
  server: OpencodeServer,
  conversation: Conversation,
  databasePath: string,
  record: SeededRecord,
): Promise<SeededCycle> {
  await conversation.close()
  await server.stop()
  const store = MemoryStore.open(databasePath, conversation.sessionID)
  let recordId: string
  try {
    recordId = store.seedObservations(conversation.sessionID, record.fromId, record.coversUpToId, record.observations)
  } finally {
    store.close()
  }
  const restarted = await startOpencodeServer({
    directory: server.directory,
    home: server.home,
    databasePath,
  })
  const resumed = await startConversation(restarted.client, restarted.directory, conversation.sessionID)
  await resumed.ask(FLUSH_TURN)
  await resumed.ask(FLUSH_TURN)
  return { server: restarted, conversation: resumed, recordId }
}

export interface SessionNotices {
  readonly seen: string[]
  waitFor(sessionID: string, lead: string): Promise<string>
  waitForTurn(sessionID: string, lead: string): Promise<string | null>
  close(): Promise<void>
}

export async function openNotices(client: OpencodeClient, directory: string): Promise<SessionNotices> {
  const events = await openEvents(client, directory)
  const seen: string[] = []
  return {
    seen,
    waitFor(sessionID, lead) {
      return waitForNotice(events, sessionID, lead, seen)
    },
    waitForTurn(sessionID, lead) {
      return waitForNoticeOrTurn(events, sessionID, lead, seen)
    },
    close: () => events.close(),
  }
}

export async function awaitNotices(
  notices: SessionNotices,
  conversation: Conversation,
  sessionID: string,
  lead: string,
): Promise<string> {
  for (let turn = 0; turn < NOTICE_TURNS; turn += 1) {
    const pending = notices.waitForTurn(sessionID, lead)
    await conversation.ask(FLUSH_TURN)
    const found = await pending
    if (typeof found === "string") return found
    if (notices.seen.some((notice) => notice.startsWith(CONSOLIDATION_STARTED))) break
  }
  return notices.waitFor(sessionID, lead)
}

async function waitForNoticeOrTurn(
  events: EventStream,
  sessionID: string,
  lead: string,
  seen: string[],
): Promise<string | null> {
  for (;;) {
    const event = await nextMatchingEvent(
      events,
      (candidate) =>
        candidate.data.sessionID === sessionID &&
        (candidate.type === "session.execution.succeeded" || typeof noticeText(candidate) === "string"),
      CYCLE_TIMEOUT_MS,
      `the notice starting with ${lead}`,
    )
    if (event.type === "session.execution.succeeded") return null
    const text = noticeText(event)
    if (typeof text !== "string") continue
    seen.push(text)
    if (text.includes(lead)) return text
  }
}

export interface RecordedOutcome {
  readonly verdicts: RectifiedObservation[]
  readonly consolidated: ObservationsConsolidated[]
}

export function outcomeOf(databasePath: string, sessionID: string, recordId: string): RecordedOutcome {
  const store = MemoryStore.open(databasePath, sessionID)
  try {
    const rectified = store.rectified(sessionID).filter((record) => record.recordId === recordId)
    return { verdicts: rectified.flatMap((record) => record.observations), consolidated: store.consolidated(sessionID) }
  } finally {
    store.close()
  }
}

async function waitForNotice(events: EventStream, sessionID: string, lead: string, seen: string[]): Promise<string> {
  for (;;) {
    const event = await nextMatchingEvent(
      events,
      (candidate) => candidate.data.sessionID === sessionID && typeof noticeText(candidate) === "string",
      CYCLE_TIMEOUT_MS,
      `the notice starting with ${lead}`,
    )
    const text = noticeText(event)
    if (typeof text !== "string") continue
    seen.push(text)
    if (text.includes(lead)) return text
  }
}
