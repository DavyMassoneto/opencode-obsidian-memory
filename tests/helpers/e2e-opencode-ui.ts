import Type from "typebox"
import { Value } from "typebox/value"

import { eventText, nextMatchingEvent, noticeText, openEvents, sendRequest } from "./e2e-opencode-client.ts"
import { FormListSchema, SessionCreateSchema } from "./e2e-opencode-schemas.ts"
import type { OpencodeClient, OpencodeEvent } from "./e2e-opencode-types.ts"

const FORM_TIMEOUT_MS = 60_000
const MESSAGE_LIMIT = 200

const TranscriptMessageSchema = Type.Object(
  { type: Type.String(), text: Type.Optional(Type.String()) },
  { additionalProperties: true },
)

const TranscriptSchema = Type.Object({ data: Type.Array(TranscriptMessageSchema) }, { additionalProperties: true })

const SessionInfoSchema = Type.Object(
  { id: Type.String(), title: Type.Optional(Type.String()) },
  { additionalProperties: true },
)

const SessionListSchema = Type.Object({ data: Type.Array(SessionInfoSchema) }, { additionalProperties: true })

export interface UiForm {
  id: string
  key: string
  options: string[]
}

export async function createUiSession(client: OpencodeClient, directory: string): Promise<string> {
  const body = JSON.stringify({ location: { directory } })
  const text = await sendRequest(client, "POST", "/api/session", body)
  const response = JSON.parse(text)
  if (!Value.Check(SessionCreateSchema, response)) throw new Error(`POST /api/session answered ${text}`)
  return response.data.id
}

export function runUiCommand(client: OpencodeClient, sessionID: string, name: string): Promise<string> {
  return sendRequest(client, "POST", `/api/session/${sessionID}/command`, JSON.stringify({ name, text: "" }))
}

export async function waitForUiForm(
  client: OpencodeClient,
  sessionID: string,
  except: readonly string[],
  title?: string,
): Promise<UiForm> {
  const events = await openEvents(client)
  try {
    const known = await nextUiForm(client, sessionID, except, title)
    if (known) return known
    await nextMatchingEvent(
      events,
      (event) => formSessionOf(event) === sessionID,
      FORM_TIMEOUT_MS,
      `a form in the session ${sessionID}`,
    )
  } finally {
    await events.close()
  }
  const form = await nextUiForm(client, sessionID, except, title)
  if (!form) throw new Error(`The session ${sessionID} showed no form`)
  return form
}

export async function replyUiForm(
  client: OpencodeClient,
  sessionID: string,
  form: UiForm,
  value: string,
): Promise<boolean> {
  const body = JSON.stringify({ answer: { [form.key]: value } })
  const response = await fetch(`${client.baseUrl}/api/session/${sessionID}/form/${form.id}/reply`, {
    method: "POST",
    headers: { Authorization: client.authorization, "content-type": "application/json" },
    body,
  })
  await response.text()
  return response.ok
}

export async function flushSessionNotices(client: OpencodeClient, sessionID: string): Promise<void> {
  await sendRequest(client, "POST", `/api/session/${sessionID}/prompt`, JSON.stringify({ text: "Reply with only OK." }))
}

export function uiSessionTranscript(client: OpencodeClient, sessionID: string): Promise<string> {
  return sendRequest(client, "GET", `/api/session/${sessionID}/message?order=asc&limit=${MESSAGE_LIMIT}`, undefined)
}

export async function waitForTranscriptText(
  client: OpencodeClient,
  sessionID: string,
  wanted: string,
): Promise<string> {
  const events = await openEvents(client)
  try {
    const known = await uiSessionTranscript(client, sessionID)
    if (known.includes(wanted)) return known
    const deadline = Date.now() + FORM_TIMEOUT_MS
    for (;;) {
      await nextMatchingEvent(
        events,
        (event) => carriesSessionText(event, sessionID),
        deadline - Date.now(),
        `a message containing ${wanted}`,
      )
      const transcript = await uiSessionTranscript(client, sessionID)
      if (transcript.includes(wanted)) return transcript
    }
  } finally {
    await events.close()
  }
}

export function syntheticNotices(transcript: string): string[] {
  const parsed = JSON.parse(transcript)
  if (!Value.Check(TranscriptSchema, parsed)) return []
  return parsed.data.flatMap((message) => {
    if (message.type !== "synthetic") return []
    if (typeof message.text !== "string") return []
    return [message.text]
  })
}

export async function sessionTitles(client: OpencodeClient, directory: string): Promise<string[]> {
  const path = `/api/session?limit=100&location[directory]=${encodeURIComponent(directory)}`
  const text = await sendRequest(client, "GET", path, undefined)
  const response = JSON.parse(text)
  if (!Value.Check(SessionListSchema, response)) throw new Error(`GET ${path} answered an unreadable list: ${text}`)
  return response.data.flatMap((session) => {
    if (typeof session.title !== "string") return []
    return [session.title]
  })
}

async function nextUiForm(
  client: OpencodeClient,
  sessionID: string,
  except: readonly string[],
  title?: string,
): Promise<UiForm | null> {
  const path = `/api/session/${sessionID}/form`
  const text = await sendRequest(client, "GET", path, undefined)
  const response = JSON.parse(text)
  if (!Value.Check(FormListSchema, response)) throw new Error(`GET ${path} answered ${text}`)
  for (const info of response.data) {
    if (except.includes(info.id)) continue
    const field = info.fields.at(0)
    if (!field) continue
    if (typeof title === "string" && typeof field.title === "string" && !field.title.startsWith(title)) continue
    const options: string[] = []
    if (field.options) for (const option of field.options) options.push(option.value)
    return { id: info.id, key: field.key, options }
  }
  return null
}

function formSessionOf(event: OpencodeEvent): string | null {
  if (event.type !== "form.created") return null
  const sessionID = Reflect.get(Reflect.get(event.data, "form"), "sessionID")
  if (typeof sessionID !== "string") return null
  return sessionID
}

function carriesSessionText(event: OpencodeEvent, sessionID: string): boolean {
  if (event.data.sessionID !== sessionID) return false
  if (event.type === "session.execution.succeeded") return true
  if (event.type === "session.inbox.delivered") return true
  if (event.type === "session.step.ended") return true
  const text = noticeText(event)
  if (typeof text === "string") return true
  return typeof eventText(event) === "string"
}
