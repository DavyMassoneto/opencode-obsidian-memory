import type { CheckpointState, SessionRecord } from "#src/services"
import type { Failed, Succeeded } from "#src/shared"
import type { MemoryOperationRefusal } from "#src/usecases/operation-context"
import type { MemoryResolutionRefusal } from "#src/usecases/resolve-memory"

export interface CompactSessionRequest {
  records: SessionRecord[]
  keepID: string | null
}

export interface CompactedSession {
  summary: string
  fallback: boolean
  checkpoint?: CheckpointState
}

export interface CompactionRefusal extends Failed {
  reason: "not-observed" | "boundary-missing"
}

export type CompactSessionResult =
  | Succeeded<CompactedSession>
  | CompactionRefusal
  | MemoryResolutionRefusal
  | MemoryOperationRefusal
