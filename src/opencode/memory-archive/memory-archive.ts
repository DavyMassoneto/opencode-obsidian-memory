import type { ToolContext } from "@opencode/plugin/promise/tool"

import { reportFailure, reportSuccess } from "#src/opencode/change-report"
import { answerOf, noSessionAnswer, type ToolContent } from "#src/opencode/tool-response"
import type { ToolWiring } from "#src/opencode/wiring"
import { archiveMemory } from "#src/usecases"
import { ARCHIVED_PREFIX, MEMORY_ARCHIVE_TOOL_DESCRIPTION, MEMORY_ARCHIVE_TOOL_NAME } from "./constants.ts"
import { MemoryArchiveInput } from "./schemas.ts"
import type { MemoryArchiveParams, MemoryArchiveTool } from "./types.ts"

export function memoryArchiveTool(wiring: ToolWiring): MemoryArchiveTool {
  return {
    name: MEMORY_ARCHIVE_TOOL_NAME,
    description: MEMORY_ARCHIVE_TOOL_DESCRIPTION,
    input: MemoryArchiveInput,
    execute: (input, context) => runMemoryArchive(input, context, wiring),
  }
}

export async function runMemoryArchive(
  params: MemoryArchiveParams,
  context: ToolContext,
  wiring: ToolWiring,
): Promise<ToolContent> {
  const operation = wiring.sessions.currentOperation(
    context.sessionID,
    wiring.paths,
    wiring.workingFolder,
    context.signal,
  )
  if (!operation) return answerOf(noSessionAnswer())
  const result = await archiveMemory({ vault: params.vault, path: params.path }, operation)
  if (!result.succeeded) return answerOf(reportFailure(result, params.path))
  const { vault, archivedPath, maintenanceProblems } = result.output
  return answerOf(reportSuccess(`${ARCHIVED_PREFIX} ${vault}: ${archivedPath}`, maintenanceProblems))
}
