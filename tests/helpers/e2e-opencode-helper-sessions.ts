import { type ListedSession, listedSessions, rootSessions } from "./e2e-opencode-listed-sessions.ts"
import { delay } from "./e2e-opencode-observation.ts"
import type { OpencodeClient } from "./e2e-opencode-types.ts"

const SAMPLE_INTERVAL_MS = 200

export interface HelperSighting {
  helper: ListedSession
  roots: ListedSession[]
}

export async function waitForHelperSighting(
  client: OpencodeClient,
  directory: string,
  timeoutMs: number,
): Promise<HelperSighting> {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const listed = await listedSessions(client, directory)
    const helper = listed.find((session) => session.helper)
    if (helper) return { helper, roots: await rootSessions(client, directory) }
    if (Date.now() >= deadline) throw new Error("The E2E never saw a helper session")
    await delay(SAMPLE_INTERVAL_MS)
  }
}
