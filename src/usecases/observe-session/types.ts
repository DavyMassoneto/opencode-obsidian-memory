import type { ChunkRange, GroundedDraft, MemoryConfig, ObserveStepResult, SessionRecord } from "#src/services"
import type { Failed, Succeeded } from "#src/shared"
import type { MemoryResolutionRefusal } from "#src/usecases/resolve-memory"

export interface CycleSettings {
  vaultConfigured: boolean
  observer: MemoryConfig["observer"]
  compaction: MemoryConfig["compaction"]
  consolidator: MemoryConfig["consolidator"]
}

export type CycleSettingsResult = Succeeded<CycleSettings> | MemoryResolutionRefusal

export interface ObserveChunkRequest {
  records: SessionRecord[]
  range: ChunkRange
}

export type ObserveChunkResult =
  | Succeeded<GroundedDraft[]>
  | Extract<ObserveStepResult, Failed>
  | MemoryResolutionRefusal
