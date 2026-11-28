import type { SessionDomain } from "@opencode/plugin/promise/session"

import { HELPER_MARKER_KEY, HELPER_MARKER_VALUE } from "./constants.ts"
import type { HelperSessionDomain, SessionListEntry } from "./types.ts"

export async function removeHelperSessions(session: HelperSessionDomain): Promise<void> {
  for (const sessionID of await helperSessionsOf(session)) await quietlyRemove(session, sessionID)
}

async function helperSessionsOf(session: HelperSessionDomain): Promise<string[]> {
  try {
    return await listedHelpers(session)
  } catch (error) {
    if (!(error instanceof Error)) throw error
    return []
  }
}

async function listedHelpers(session: HelperSessionDomain): Promise<string[]> {
  const found: string[] = []
  let page = await session.list({ limit: 200 })
  for (;;) {
    for (const entry of page.data) {
      if (!isHelper(entry)) continue
      found.push(entry.id)
    }
    const next = page.cursor.next
    if (typeof next !== "string") return found
    page = await session.list({ limit: 200, cursor: next })
  }
}

function isHelper(entry: SessionListEntry): boolean {
  const metadata = entry.metadata
  if (!metadata) return false
  return metadata[HELPER_MARKER_KEY] === HELPER_MARKER_VALUE
}

async function quietlyRemove(session: Pick<SessionDomain, "remove">, sessionID: string): Promise<void> {
  try {
    await session.remove({ sessionID })
  } catch (error) {
    if (!(error instanceof Error)) throw error
  }
}
