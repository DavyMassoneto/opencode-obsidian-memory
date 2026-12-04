import {
  type CompletionPort,
  groundTaskObservations,
  inventoryDrafts,
  localTimestamp,
  nowMs,
  type ObserverDraft,
  observerTextPages,
  observeStep,
} from "#src/services"
import type { MemoryOperationContext } from "#src/usecases/operation-context"
import { resolveMemory } from "#src/usecases/resolve-memory"
import type { ObserveChunkRequest, ObserveChunkResult } from "./types.ts"

export async function observeChunk(
  request: ObserveChunkRequest,
  context: MemoryOperationContext,
  complete: CompletionPort,
): Promise<ObserveChunkResult> {
  const resolved = await resolveMemory(context)
  if (!resolved.succeeded) return resolved
  const { observer } = resolved.output.config
  const pages = observerTextPages(request.records, request.range, observer.chunkTokens)
  const drafts: ObserverDraft[] = []
  const now = localTimestamp(nowMs())
  for (const chunk of pages) {
    const page = await observeStep(
      { signal: context.signal, model: observer.model, thinking: observer.thinking, chunk, now },
      complete,
    )
    if (!page.succeeded) return page
    drafts.push(...page.output)
  }
  const timestamp = now.slice(0, 16).replace("T", " ")
  const inventory = inventoryDrafts(request.records, request.range, timestamp, drafts)
  return {
    succeeded: true,
    output: groundTaskObservations([...drafts, ...inventory], request.records, request.range),
  }
}
