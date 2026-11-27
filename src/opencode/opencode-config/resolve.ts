import { hostConfigFolders, opencodeConfigFolder } from "#src/opencode/paths"
import { CONFIG_FILE_ENVIRONMENT } from "./constants.ts"
import { ancestorFolders, opencodeConfigFiles } from "./paths.ts"

export function compactionConfigPaths(workingFolder: string, home: string): string[] {
  const globalFolder = opencodeConfigFolder(hostConfigFolders(home))
  const folders = ancestorFolders(workingFolder)
  const explicit = explicitConfigFile()
  if (typeof explicit === "string") return opencodeConfigFiles({ globalFolder, explicitFile: explicit, folders })
  return opencodeConfigFiles({ globalFolder, folders })
}

function explicitConfigFile(): string | undefined {
  const configured = process.env[CONFIG_FILE_ENVIRONMENT]
  if (typeof configured !== "string") return undefined
  if (configured.trim().length === 0) return undefined
  return configured.trim()
}
