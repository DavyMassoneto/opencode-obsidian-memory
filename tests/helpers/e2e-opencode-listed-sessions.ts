import type { Static } from "typebox"
import Type from "typebox"
import { Value } from "typebox/value"

import { HELPER_MARKER_KEY, HELPER_MARKER_VALUE } from "#src/opencode"
import { sendRequest } from "./e2e-opencode-client.ts"
import type { OpencodeClient } from "./e2e-opencode-types.ts"

const SessionMetadataSchema = Type.Record(Type.String(), Type.Unknown())

const ListedSessionSchema = Type.Object(
  {
    id: Type.String(),
    parentID: Type.Optional(Type.Union([Type.String(), Type.Null()])),
    title: Type.Optional(Type.Union([Type.String(), Type.Null()])),
    metadata: Type.Optional(Type.Union([SessionMetadataSchema, Type.Null()])),
  },
  { additionalProperties: true },
)

const ListedSessionsSchema = Type.Object({ data: Type.Array(ListedSessionSchema) })

export interface ListedSession {
  id: string
  parentID: string | null
  title: string | null
  helper: boolean
}

export function listedSessions(client: OpencodeClient, directory: string): Promise<ListedSession[]> {
  return sessionsAt(client, `/api/session?limit=100&location[directory]=${encodeURIComponent(directory)}`)
}

export function rootSessions(client: OpencodeClient, directory: string): Promise<ListedSession[]> {
  return sessionsAt(client, `/api/session?limit=100&parentID=null&location[directory]=${encodeURIComponent(directory)}`)
}

async function sessionsAt(client: OpencodeClient, path: string): Promise<ListedSession[]> {
  const text = await sendRequest(client, "GET", path, undefined)
  const response = JSON.parse(text)
  if (!Value.Check(ListedSessionsSchema, response)) throw new Error(`GET ${path} answered an unreadable list: ${text}`)
  return response.data.map(listedSessionOf)
}

function listedSessionOf(session: Static<typeof ListedSessionSchema>): ListedSession {
  const parentID = session.parentID
  const title = session.title
  const found: ListedSession = {
    id: session.id,
    parentID: null,
    title: null,
    helper: markedHelper(session.metadata),
  }
  if (typeof parentID === "string") found.parentID = parentID
  if (typeof title === "string") found.title = title
  return found
}

function markedHelper(metadata: Static<typeof SessionMetadataSchema> | null | undefined): boolean {
  if (!metadata) return false
  return metadata[HELPER_MARKER_KEY] === HELPER_MARKER_VALUE
}
