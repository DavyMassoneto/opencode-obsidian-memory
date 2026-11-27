import type { ToolContext } from "@opencode/plugin/promise/tool"

import { answerOf, noSessionAnswer, type ToolContent } from "#src/opencode/tool-response"
import type { ToolWiring } from "#src/opencode/wiring"
import { getMemory } from "#src/usecases"
import { MEMORY_GET_TOOL_DESCRIPTION, MEMORY_GET_TOOL_NAME } from "./constants.ts"
import { respondToGet } from "./respond.ts"
import { MemoryGetInput } from "./schemas.ts"
import type { MemoryGetParams, MemoryGetTool } from "./types.ts"

export function memoryGetTool(wiring: ToolWiring): MemoryGetTool {
  return {
    name: MEMORY_GET_TOOL_NAME,
    description: MEMORY_GET_TOOL_DESCRIPTION,
    input: MemoryGetInput,
    execute: (input, context) => runMemoryGet(input, context, wiring),
  }
}

export async function runMemoryGet(
  params: MemoryGetParams,
  context: ToolContext,
  wiring: ToolWiring,
): Promise<ToolContent> {
  const request = { vault: params.vault, path: params.path }
  const read = { ...request, sourceCallId: context.id }
  const result = await wiring.sessions.readFresh(
    context.sessionID,
    wiring.paths,
    wiring.workingFolder,
    context.signal,
    (operation) => getMemory(read, operation),
  )
  if (!result) return answerOf(noSessionAnswer())
  return answerOf(respondToGet(request, result))
}
