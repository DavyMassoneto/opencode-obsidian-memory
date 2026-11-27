import { join } from "node:path"

import { Value } from "typebox/value"

import type { VaultAccessRequest } from "#src/usecases"
import { GLOB_METACHARACTERS, PATCH_PATH_HEADERS } from "./constants.ts"
import { FilePathInput, GlobInput, PatchInput, SearchInput, ShellInput } from "./schemas.ts"
import type { GuardInput, ToolBeforeEvent } from "./types.ts"

export function accessRequestsOf(event: ToolBeforeEvent, cwd: string): VaultAccessRequest[] {
  return accessRequestsFor(event.tool, event.input, cwd)
}

export function accessRequestsFor(tool: string, input: GuardInput, cwd: string): VaultAccessRequest[] {
  if (tool === "read") return fileRequests(input)
  if (tool === "write") return fileRequests(input)
  if (tool === "edit") return fileRequests(input)
  if (tool === "grep") return grepRequests(input, cwd)
  if (tool === "glob") return globRequests(input, cwd)
  if (tool === "shell") return commandRequests(input)
  if (tool === "patch") return patchRequests(input)
  return []
}

function fileRequests(input: GuardInput): VaultAccessRequest[] {
  if (!Value.Check(FilePathInput, input)) return []
  return [{ kind: "file", path: input.path }]
}

function commandRequests(input: GuardInput): VaultAccessRequest[] {
  if (!Value.Check(ShellInput, input)) return []
  return [{ kind: "command", command: input.command }]
}

function grepRequests(input: GuardInput, cwd: string): VaultAccessRequest[] {
  if (!Value.Check(SearchInput, input)) return []
  return searchRequests(pathOrFolder(input.path, cwd), literalPrefix(input.include))
}

function globRequests(input: GuardInput, cwd: string): VaultAccessRequest[] {
  if (!Value.Check(GlobInput, input)) return []
  return searchRequests(pathOrFolder(input.path, cwd), literalPrefix(input.pattern))
}

function patchRequests(input: GuardInput): VaultAccessRequest[] {
  if (!Value.Check(PatchInput, input)) return []
  const requests: VaultAccessRequest[] = []
  for (const line of input.patchText.split("\n")) {
    const path = patchPathOf(line)
    if (path) requests.push({ kind: "file", path })
  }
  return requests
}

function patchPathOf(line: string): string | null {
  const trimmed = line.trim()
  for (const header of PATCH_PATH_HEADERS) {
    if (trimmed.startsWith(header)) {
      const path = trimmed.slice(header.length).trim()
      if (path.length > 0) return path
    }
  }
  return null
}

function searchRequests(root: string, prefix: string): VaultAccessRequest[] {
  const requests: VaultAccessRequest[] = [{ kind: "tree", path: root }]
  if (prefix === "") return requests
  requests.push({ kind: "tree", path: prefix }, { kind: "tree", path: join(root, prefix) })
  return requests
}

function literalPrefix(glob: string | undefined): string {
  if (typeof glob !== "string") return ""
  const first = glob.search(GLOB_METACHARACTERS)
  if (first === -1) return glob
  return glob.slice(0, first)
}

function pathOrFolder(path: string | undefined, cwd: string): string {
  if (typeof path === "string") return path
  return cwd
}
