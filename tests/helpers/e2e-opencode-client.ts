import { Value } from "typebox/value"

import { EventSchema, PluginListSchema } from "./e2e-opencode-schemas.ts"
import type {
  EventMatch,
  EventStream,
  EventWaiter,
  OpencodeClient,
  OpencodeEvent,
  PluginInfo,
} from "./e2e-opencode-types.ts"

const PLUGIN_TIMEOUT_MS = 60_000

function locationQuery(directory: string): string {
  return `location[directory]=${encodeURIComponent(directory)}`
}

export async function sendRequest(
  client: OpencodeClient,
  method: string,
  path: string,
  body: string | undefined,
): Promise<string> {
  const request: RequestInit = {
    method,
    headers: { Authorization: client.authorization, "content-type": "application/json" },
  }
  if (body) request.body = body
  const response = await fetch(`${client.baseUrl}${path}`, request)
  const text = await response.text()
  if (!response.ok) throw new Error(`${method} ${path} answered ${response.status}: ${text}`)
  return text
}

export async function pluginList(client: OpencodeClient, directory: string): Promise<PluginInfo[]> {
  const text = await sendRequest(client, "GET", `/api/plugin?${locationQuery(directory)}`, undefined)
  const response = JSON.parse(text)
  if (!Value.Check(PluginListSchema, response)) throw new Error(`GET /api/plugin answered an unreadable list: ${text}`)
  return response.data
}

export async function waitForPlugin(client: OpencodeClient, directory: string, id: string): Promise<PluginInfo> {
  const events = await openEvents(client, directory)
  try {
    const loaded = (await pluginList(client, directory)).find((plugin) => plugin.id === id)
    if (loaded) return loaded
    await nextMatchingEvent(
      events,
      (event) => event.type === "plugin.updated",
      PLUGIN_TIMEOUT_MS,
      `the plugin ${id} to load`,
    )
  } finally {
    await events.close()
  }
  const found = (await pluginList(client, directory)).find((plugin) => plugin.id === id)
  if (!found) throw new Error(`OpenCode did not load the plugin ${id}`)
  return found
}

export function eventText(event: OpencodeEvent): string | null {
  const text = Reflect.get(event.data, "text")
  if (typeof text !== "string") return null
  return text
}

export function noticeText(event: OpencodeEvent): string | null {
  if (event.type !== "session.inbox.enqueued") return null
  const item = Reflect.get(event.data, "item")
  if (!item) return null
  if (typeof item !== "object") return null
  if (Reflect.get(item, "type") !== "synthetic") return null
  const payload = Reflect.get(item, "payload")
  if (!payload) return null
  if (typeof payload !== "object") return null
  const text = Reflect.get(payload, "text")
  if (typeof text !== "string") return null
  return text
}

export async function nextMatchingEvent(
  events: EventStream,
  match: EventMatch,
  timeoutMs: number,
  what: string,
): Promise<OpencodeEvent> {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const event = await nextEvent(events, deadline - Date.now(), what)
    if (match(event)) return event
  }
}

async function nextEvent(events: EventStream, timeoutMs: number, what: string): Promise<OpencodeEvent> {
  const expired = new Promise<never>((_resolve, reject) => {
    setTimeout(() => reject(new Error(`The E2E never saw ${what}`)), timeoutMs).unref()
  })
  return Promise.race([events.next(), expired])
}

export async function openEvents(client: OpencodeClient, directory?: string): Promise<EventStream> {
  const response = await fetch(`${client.baseUrl}${eventsPath(client, directory)}`, {
    headers: { Authorization: client.authorization, accept: "text/event-stream" },
  })
  if (!response.ok) throw new Error(`GET /api/event answered ${response.status}`)
  if (!response.body) throw new Error("GET /api/event answered no body")
  return eventStream(response.body.getReader())
}

function eventsPath(client: OpencodeClient, directory: string | undefined): string {
  if (typeof directory === "string") return `/api/event?${locationQuery(directory)}`
  return `/api/event?${locationQuery(client.directory)}`
}

function eventStream(reader: ReadableStreamDefaultReader<Uint8Array>): EventStream {
  const decoder = new TextDecoder()
  const received: OpencodeEvent[] = []
  const waiting: EventWaiter[] = []
  let buffered = ""
  let failure: Error | null = null

  function deliver(line: string): void {
    if (!line.startsWith("data:")) return
    const event = JSON.parse(line.slice("data:".length))
    if (!Value.Check(EventSchema, event)) throw new Error(`GET /api/event sent an unreadable event: ${line}`)
    const waiter = waiting.shift()
    if (waiter) {
      waiter.resolve(event)
      return
    }
    received.push(event)
  }

  async function pump(): Promise<void> {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) return
      buffered += decoder.decode(chunk.value)
      const lines = buffered.split("\n")
      const rest = lines.pop()
      if (typeof rest === "string") buffered = rest
      else buffered = ""
      for (const line of lines) deliver(line)
    }
  }

  function next(): Promise<OpencodeEvent> {
    const ready = received.shift()
    if (ready) return Promise.resolve(ready)
    if (failure) return Promise.reject(failure)
    return new Promise((resolve, reject) => waiting.push({ resolve, reject }))
  }

  async function close(): Promise<void> {
    await reader.cancel()
  }

  pump().catch((reason) => {
    if (reason instanceof Error) failure = reason
    else failure = new Error(String(reason))
    for (const waiter of waiting.splice(0)) waiter.reject(failure)
  })

  return { next, close }
}
