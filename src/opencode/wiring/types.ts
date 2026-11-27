import type { MemoryDataPaths } from "#src/opencode/paths"
import type { MemorySessionKeeper } from "#src/opencode/session"

export interface ToolWiring {
  paths: MemoryDataPaths
  sessions: MemorySessionKeeper
  workingFolder: string
}
