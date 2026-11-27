import type { ToolContext } from "@opencode/plugin/promise/tool"

import { reportFailure, reportSuccess } from "#src/opencode/change-report"
import { answerOf, noSessionAnswer, type ToolContent } from "#src/opencode/tool-response"
import type { ToolWiring } from "#src/opencode/wiring"
import { succeedMemory } from "#src/usecases"
import {
  MEMORY_SUCCEED_TOOL_DESCRIPTION,
  MEMORY_SUCCEED_TOOL_NAME,
  NEW_NOTE_LABEL,
  REPLACED_PREFIX,
} from "./constants.ts"
import { MemorySucceedInput } from "./schemas.ts"
import type { MemorySucceedParams, MemorySucceedTool } from "./types.ts"

export function memorySucceedTool(wiring: ToolWiring): MemorySucceedTool {
  return {
    name: MEMORY_SUCCEED_TOOL_NAME,
    description: MEMORY_SUCCEED_TOOL_DESCRIPTION,
    input: MemorySucceedInput,
    execute: (input, context) => runMemorySucceed(input, context, wiring),
  }
}

export async function runMemorySucceed(
  params: MemorySucceedParams,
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
  const { vault, path, folder, statement, type, body, dontForget } = params
  const result = await succeedMemory({ vault, path, folder, draft: { statement, type, body, dontForget } }, operation)
  if (!result.succeeded) return answerOf(reportFailure(result, path))
  const { archivedPath, successorPath, maintenanceProblems } = result.output
  const line = `${REPLACED_PREFIX} ${result.output.vault}: ${archivedPath}; ${NEW_NOTE_LABEL} ${successorPath}`
  return answerOf(reportSuccess(line, maintenanceProblems))
}
