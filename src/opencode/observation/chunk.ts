import type { GroundedDraft } from "#src/usecases"
import { assignObservationIds, ledgerOf, observeChunk, recordedData } from "#src/usecases"
import { OBSERVER_SESSION_TITLE, OBSERVER_UNEXPECTED } from "./constants.ts"
import { notify, observerSavedNotice } from "./notice.ts"
import type { ChunkDeps, ChunkRequest } from "./types.ts"

async function commit(deps: ChunkDeps, request: ChunkRequest, drafts: GroundedDraft[]): Promise<void> {
  await deps.store.appendComputed(request.sessionID, async (records) => {
    const { used } = ledgerOf([...request.records, ...records])
    return { kind: "observations", data: recordedData(request.range, assignObservationIds(drafts, used)) }
  })
  await notify(deps.ui, request.sessionID, observerSavedNotice(drafts.length), "info")
}

export async function runChunk(deps: ChunkDeps, request: ChunkRequest): Promise<string[]> {
  try {
    const model = request.settings.observer.model
    const task = await deps.completion.open({ title: OBSERVER_SESSION_TITLE, model, parentID: request.sessionID })
    try {
      const signal = AbortSignal.any([request.signal, request.operation.signal])
      const result = await observeChunk(
        { records: request.records, range: request.range },
        { ...request.operation, signal },
        task.complete,
      )
      if (!result.succeeded) return result.problems
      await commit(deps, request, result.output)
      return []
    } finally {
      await task.close()
    }
  } catch (error) {
    if (error instanceof Error) return [error.message]
    return [OBSERVER_UNEXPECTED]
  }
}
