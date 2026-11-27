import { dirname, join, resolve } from "node:path"

import { CONFIG_FILE_NAMES, PROJECT_CONFIG_FOLDER } from "./constants.ts"
import type { OpenCodeConfigFilesRequest } from "./types.ts"

export function opencodeConfigFiles(request: OpenCodeConfigFilesRequest): string[] {
  const project = request.folders.filter((folder) => !sameFolder(folder, request.globalFolder))
  const files = [configFilesOf(request.globalFolder)]
  if (typeof request.explicitFile === "string") files.push([request.explicitFile])
  files.push(project.flatMap((folder) => configFilesOf(folder)))
  files.push(project.flatMap((folder) => configFilesOf(join(folder, PROJECT_CONFIG_FOLDER))))
  return files.flat()
}

export function ancestorFolders(workingFolder: string): string[] {
  const folders: string[] = []
  let current = resolve(workingFolder)
  for (;;) {
    folders.push(current)
    const parent = dirname(current)
    if (parent === current) break
    current = parent
  }
  return folders.toReversed()
}

function configFilesOf(folder: string): string[] {
  return CONFIG_FILE_NAMES.map((name) => join(folder, name))
}

function sameFolder(left: string, right: string): boolean {
  const leftPath = resolve(left)
  const rightPath = resolve(right)
  if (process.platform === "win32" || process.platform === "darwin") {
    return leftPath.toLowerCase() === rightPath.toLowerCase()
  }
  return leftPath === rightPath
}
