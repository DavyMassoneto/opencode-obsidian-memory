import { join } from "node:path"

import {
  CONFIG_DIR_ENVIRONMENT,
  CONFIG_FILE_NAME,
  CONFIG_FOLDER_NAME,
  CONFIG_HOME_ENVIRONMENT,
  DATA_FOLDER_NAME,
  HOME_CONFIG_FOLDER_NAME,
  INDEX_FOLDER_NAME,
  MODEL_FOLDER_NAME,
} from "./constants.ts"
import type { HostConfigFolders, MemoryDataPaths } from "./types.ts"

export function hostConfigFolders(home: string): HostConfigFolders {
  return {
    configDir: process.env[CONFIG_DIR_ENVIRONMENT],
    configHome: process.env[CONFIG_HOME_ENVIRONMENT],
    home,
  }
}

export function opencodeConfigFolder(input: HostConfigFolders): string {
  if (typeof input.configDir === "string") return input.configDir
  if (typeof input.configHome === "string" && input.configHome.length > 0) {
    return join(input.configHome, CONFIG_FOLDER_NAME)
  }
  return join(input.home, HOME_CONFIG_FOLDER_NAME, CONFIG_FOLDER_NAME)
}

export function memoryDataPaths(input: HostConfigFolders): MemoryDataPaths {
  const dataFolder = join(opencodeConfigFolder(input), DATA_FOLDER_NAME)
  return {
    dataFolder,
    configPath: join(dataFolder, CONFIG_FILE_NAME),
    indexPath: join(dataFolder, INDEX_FOLDER_NAME),
    modelCachePath: join(dataFolder, MODEL_FOLDER_NAME),
  }
}
