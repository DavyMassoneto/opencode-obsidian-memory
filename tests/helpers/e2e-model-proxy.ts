import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http"
import { Readable } from "node:stream"

import Type from "typebox"
import { Value } from "typebox/value"

const ModelRequestSchema = Type.Object(
  {
    reasoning_effort: Type.Optional(Type.String()),
    output_config: Type.Optional(Type.Object({ effort: Type.Optional(Type.String()) }, { additionalProperties: true })),
  },
  { additionalProperties: true },
)

export interface ModelProxy {
  baseUrl: string
  requests: string[]
  close(): Promise<void>
}

export function reasoningEfforts(requests: readonly string[]): string[] {
  const efforts: string[] = []
  for (const request of requests) {
    const parsed = JSON.parse(request)
    if (!Value.Check(ModelRequestSchema, parsed)) continue
    if (typeof parsed.reasoning_effort === "string") efforts.push(parsed.reasoning_effort)
  }
  return efforts
}

export function anthropicEfforts(requests: readonly string[]): string[] {
  const efforts: string[] = []
  for (const request of requests) {
    const parsed = JSON.parse(request)
    if (!Value.Check(ModelRequestSchema, parsed)) continue
    const effort = parsed.output_config?.effort
    if (typeof effort === "string") efforts.push(effort)
  }
  return efforts
}

export function anthropicRequestCount(requests: readonly string[]): number {
  return requests.filter((request) => request.includes('"output_config"')).length
}

export async function startModelProxy(upstream: string): Promise<ModelProxy> {
  const requests: string[] = []
  const origin = proxyOrigin(upstream)
  const server = createServer((incoming, outgoing) => {
    void forward(incoming, outgoing, origin, requests)
  })
  await listen(server)
  const address = server.address()
  if (!address) throw new Error("the model proxy has no address")
  if (typeof address === "string") throw new Error(`the model proxy listens on a socket: ${address}`)
  return { baseUrl: `http://127.0.0.1:${address.port}/v1`, requests, close: () => close(server) }
}

function proxyOrigin(upstream: string): string {
  const url = new URL(upstream.trim())
  const path = url.pathname.replace(/\/+$/, "")
  if (!path.endsWith("/v1")) return `${url.origin}${path}`
  return `${url.origin}${path.slice(0, -"/v1".length)}`
}

async function forward(
  incoming: IncomingMessage,
  outgoing: ServerResponse,
  origin: string,
  requests: string[],
): Promise<void> {
  const body = await readBody(incoming)
  requests.push(body)
  const method = incoming.method
  const url = incoming.url
  if (!method || !url) {
    outgoing.destroy()
    return
  }
  const answer = await fetch(`${origin}${url}`, { method, headers: forwardHeaders(incoming), body })
  outgoing.writeHead(answer.status, Object.fromEntries(answer.headers))
  if (!answer.body) {
    outgoing.end()
    return
  }
  Readable.fromWeb(answer.body).pipe(outgoing)
}

function forwardHeaders(incoming: IncomingMessage): Headers {
  const headers = new Headers({ "accept-encoding": "identity" })
  for (const [name, value] of Object.entries(incoming.headers)) {
    if (name === "host" || name === "content-length" || name === "connection" || name === "accept-encoding") continue
    if (typeof value === "string") headers.set(name, value)
  }
  return headers
}

function readBody(incoming: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = []
    incoming.on("data", (chunk: Buffer) => chunks.push(chunk))
    incoming.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")))
  })
}

function listen(server: Server): Promise<void> {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve()))
}

function close(server: Server): Promise<void> {
  return new Promise((resolve) => server.close(() => resolve()))
}
