import { catalogOf } from "./catalog.ts"
import { commandUi } from "./portal.ts"
import type { CommandSources, CommandWiring } from "./types.ts"

export function commandWiring(sources: CommandSources): CommandWiring {
  return {
    paths: sources.paths,
    sessions: sources.sessions,
    workingFolder: sources.workingFolder,
    ui: commandUi(sources.port),
    catalog: catalogOf(sources.catalog),
    omLoaded: sources.omLoaded,
    completion: sources.completion,
    compaction: sources.compaction,
  }
}
