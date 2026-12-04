import type { EventDomain } from "@opencode/plugin/promise/event"
import { Schema } from "effect"

import type { CompactionRuntime } from "./runtime.ts"
import { CompactionMetadataSchema } from "./schemas.ts"

export async function watchCompaction(domain: EventDomain, runtime: CompactionRuntime): Promise<void> {
  const events = domain.subscribe({
    types: ["session.compaction.ended", "session.compaction.failed"],
    signal: runtime.signal,
  })
  try {
    for await (const event of events) {
      if (event.type === "session.compaction.failed") {
        runtime.failed(event.data.sessionID)
        continue
      }
      const metadata = event.metadata
      if (!Schema.is(CompactionMetadataSchema)(metadata)) continue
      runtime.ended(event.data.sessionID, metadata.keepID, metadata.boundary, metadata.coveredThrough)
    }
  } catch {
    return
  }
}
