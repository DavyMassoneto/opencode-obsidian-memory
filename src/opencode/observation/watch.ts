import type { EventDomain } from "@opencode/plugin/promise/event"

import type { ObservationRuntime } from "./runtime.ts"

export async function watchConversations(domain: EventDomain, runtime: ObservationRuntime): Promise<void> {
  const events = domain.subscribe({
    types: [
      "session.step.ended",
      "session.execution.succeeded",
      "session.execution.failed",
      "session.execution.interrupted",
    ],
    signal: runtime.signal,
  })
  try {
    for await (const event of events) {
      if (event.type !== "session.step.ended") {
        runtime.tick(event.data.sessionID, null)
        continue
      }
      const tokens = event.data.tokens
      runtime.tick(event.data.sessionID, tokens.input + tokens.cache.read + tokens.cache.write)
    }
  } catch {
    return
  }
}
