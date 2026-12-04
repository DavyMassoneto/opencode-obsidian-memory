import type { Static } from "typebox"
import { Value } from "typebox/value"

import { E2E_MODEL, E2E_PROVIDER } from "./e2e-opencode.ts"
import { nextMatchingEvent, openEvents, sendRequest } from "./e2e-opencode-client.ts"
import {
  AssistantMessageSchema,
  PromptAdmissionSchema,
  SessionCreateSchema,
  SessionMessagesSchema,
  TextPartSchema,
  ToolContentEnvelopeSchema,
  ToolErrorEnvelopeSchema,
  ToolPartSchema,
} from "./e2e-opencode-schemas.ts"
import type {
  AssistantMessage,
  Conversation,
  EventStream,
  ObservedCall,
  OpencodeClient,
  SessionMessage,
  TextPart,
  ToolPart,
} from "./e2e-opencode-types.ts"

const TURN_TIMEOUT_MS = 180_000
const MESSAGE_LIMIT = 200
const TERMINAL_EVENTS = ["session.execution.succeeded", "session.execution.failed", "session.execution.interrupted"]

export async function startConversation(
  client: OpencodeClient,
  directory: string,
  resumedSessionID?: string,
): Promise<Conversation> {
  const events = await openEvents(client, directory)
  const sessionID = await sessionOf(resumedSessionID, client, directory)
  return {
    sessionID,
    ask: (text) => runTurn(client, events, sessionID, text),
    close: () => events.close(),
  }
}

async function sessionOf(resumed: string | undefined, client: OpencodeClient, directory: string): Promise<string> {
  if (typeof resumed === "string") return resumed
  return createSession(client, directory)
}

export function toolParts(message: AssistantMessage): ToolPart[] {
  const parts: ToolPart[] = []
  for (const part of message.content) {
    if (Value.Check(ToolPartSchema, part)) parts.push(part)
  }
  return parts
}

export function messageText(message: AssistantMessage): string {
  const parts: TextPart[] = []
  for (const part of message.content) {
    if (Value.Check(TextPartSchema, part)) parts.push(part)
  }
  return parts.map((part) => part.text).join("\n")
}

export function callsOf(messages: AssistantMessage[], name: string): ObservedCall[] {
  return observedCalls(messages).filter((call) => call.name === name)
}

export function observedCalls(messages: AssistantMessage[]): ObservedCall[] {
  const calls: ObservedCall[] = []
  for (const message of messages) {
    for (const part of toolParts(message)) calls.push(...callsOfPart(part))
  }
  return calls
}

export function lastCall(messages: AssistantMessage[], name: string): ObservedCall {
  const call = callsOf(messages, name).at(-1)
  if (!call) throw new Error(`The conversation never called ${name}`)
  return call
}

export function callText(call: ObservedCall): string {
  return call.text
}

export function callError(call: ObservedCall): string {
  return call.error
}

function callsOfPart(part: ToolPart): ObservedCall[] {
  const text = partText(part)
  if (part.name === "execute") {
    const inner = innerCalls(part, text)
    if (inner.length > 0) return inner
  }
  return [{ name: part.name, status: part.state.status, text: resultText(text), error: partError(part) }]
}

function innerCalls(part: ToolPart, text: string): ObservedCall[] {
  const recorded = part.state.metadata?.toolCalls
  if (!recorded) return []
  return recorded.map((call) => ({
    name: call.tool,
    status: call.status,
    text: resultText(text),
    error: errorText(text),
  }))
}

function partText(part: ToolPart): string {
  const parts = part.state.content
  if (!parts) return ""
  const texts: string[] = []
  for (const part of parts) {
    if (typeof part.text === "string") texts.push(part.text)
  }
  return texts.join("\n")
}

function partError(part: ToolPart): string {
  const error = part.state.error
  if (!error) return errorText(partText(part))
  return error.message
}

function resultText(text: string): string {
  try {
    const parsed = JSON.parse(text)
    if (Value.Check(ToolErrorEnvelopeSchema, parsed)) return ""
    if (Value.Check(ToolContentEnvelopeSchema, parsed)) return contentTexts(parsed.content)
    return text
  } catch {
    return text
  }
}

function errorText(text: string): string {
  try {
    const parsed = JSON.parse(text)
    if (Value.Check(ToolErrorEnvelopeSchema, parsed)) return parsed.error.message
    return ""
  } catch {
    return ""
  }
}

function contentTexts(parts: Static<typeof ToolContentEnvelopeSchema>["content"]): string {
  const texts: string[] = []
  for (const part of parts) {
    if (typeof part.text === "string") texts.push(part.text)
  }
  return texts.join("\n")
}

async function createSession(client: OpencodeClient, directory: string): Promise<string> {
  const body = JSON.stringify({
    location: { directory },
    model: { providerID: E2E_PROVIDER, id: E2E_MODEL },
    permissions: [
      { action: "read", resource: "*", effect: "allow" },
      { action: "edit", resource: "*", effect: "allow" },
    ],
  })
  const text = await sendRequest(client, "POST", "/api/session", body)
  const response = JSON.parse(text)
  if (!Value.Check(SessionCreateSchema, response)) throw new Error(`POST /api/session answered ${text}`)
  return response.data.id
}

async function runTurn(
  client: OpencodeClient,
  events: EventStream,
  sessionID: string,
  text: string,
): Promise<AssistantMessage[]> {
  const deadline = Date.now() + TURN_TIMEOUT_MS
  const response = await sendRequest(client, "POST", `/api/session/${sessionID}/prompt`, JSON.stringify({ text }))
  const admission = JSON.parse(response)
  if (!Value.Check(PromptAdmissionSchema, admission)) throw new Error("OpenCode returned no admitted user prompt")
  const inboxID = admission.data.id
  await nextMatchingEvent(
    events,
    (event) =>
      event.type === "session.inbox.delivered" && event.data.sessionID === sessionID && event.data.inboxID === inboxID,
    deadline - Date.now(),
    `delivery of prompt ${inboxID}`,
  )
  await nextMatchingEvent(
    events,
    (event) => TERMINAL_EVENTS.includes(event.type) && event.data.sessionID === sessionID,
    deadline - Date.now(),
    `the end of the execution for prompt ${inboxID}`,
  )
  return assistantMessages(await sessionMessages(client, sessionID))
}

export async function sessionMessages(client: OpencodeClient, sessionID: string): Promise<SessionMessage[]> {
  const path = `/api/session/${sessionID}/message?order=asc&limit=${MESSAGE_LIMIT}`
  const text = await sendRequest(client, "GET", path, undefined)
  const response = JSON.parse(text)
  if (!Value.Check(SessionMessagesSchema, response)) throw new Error(`GET ${path} answered ${text}`)
  return response.data
}

function assistantMessages(messages: SessionMessage[]): AssistantMessage[] {
  const assistants: AssistantMessage[] = []
  for (const message of messages) {
    if (Value.Check(AssistantMessageSchema, message)) assistants.push(message)
  }
  return assistants
}
