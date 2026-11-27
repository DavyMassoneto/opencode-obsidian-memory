import type { ToolContext } from "@opencode/plugin/promise/tool"

import { reportFailure, reportSuccess } from "#src/opencode/change-report"
import { answerOf, noSessionAnswer, type ToolContent } from "#src/opencode/tool-response"
import type { ToolWiring } from "#src/opencode/wiring"
import { type UpdateMemoryRequest, updateMemory } from "#src/usecases"
import { MEMORY_UPDATE_TOOL_DESCRIPTION, MEMORY_UPDATE_TOOL_NAME, UPDATED_PREFIX } from "./constants.ts"
import { MemoryUpdateInput } from "./schemas.ts"
import type { MemoryUpdateParams, MemoryUpdateTool } from "./types.ts"

export function memoryUpdateTool(wiring: ToolWiring): MemoryUpdateTool {
  return {
    name: MEMORY_UPDATE_TOOL_NAME,
    description: MEMORY_UPDATE_TOOL_DESCRIPTION,
    input: MemoryUpdateInput,
    execute: (input, context) => runMemoryUpdate(input, context, wiring),
  }
}

export async function runMemoryUpdate(
  params: MemoryUpdateParams,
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
  const result = await updateMemory(updateRequest(params), operation)
  if (!result.succeeded) return answerOf(reportFailure(result, params.path))
  const { vault, path, maintenanceProblems } = result.output
  return answerOf(reportSuccess(`${UPDATED_PREFIX} ${vault}: ${path}`, maintenanceProblems))
}

function updateRequest(params: MemoryUpdateParams): UpdateMemoryRequest {
  const request: UpdateMemoryRequest = { vault: params.vault, path: params.path, body: params.body }
  if (typeof params.type === "string") request.type = params.type
  if (typeof params.dontForget === "boolean") request.dontForget = params.dontForget
  return request
}
