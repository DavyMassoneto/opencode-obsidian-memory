import { readOpenCodeConfigs } from "#src/services"
import type { CompactionResolution, CompactionSettingsRequest } from "./types.ts"

export function resolveCompactionSettings(request: CompactionSettingsRequest): Promise<CompactionResolution> {
  return readOpenCodeConfigs({ paths: request.paths })
}
