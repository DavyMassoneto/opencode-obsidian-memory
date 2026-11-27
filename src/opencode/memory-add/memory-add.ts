import type { ToolContext } from "@opencode/plugin/promise/tool"

import { answerOf, noSessionAnswer } from "#src/opencode/tool-response"
import type { ToolWiring } from "#src/opencode/wiring"
import { addMemory } from "#src/usecases"
import { MEMORY_ADD_TOOL_DESCRIPTION, MEMORY_ADD_TOOL_NAME } from "./constants.ts"
import { respondTo } from "./respond.ts"
import { MemoryAddInput } from "./schemas.ts"
import type { MemoryAddParams, MemoryAddResponse, MemoryAddTool } from "./types.ts"

export function memoryAddTool(wiring: ToolWiring): MemoryAddTool {
  return {
    name: MEMORY_ADD_TOOL_NAME,
    description: MEMORY_ADD_TOOL_DESCRIPTION,
    input: MemoryAddInput,
    execute: (input, context) => runMemoryAdd(input, context, wiring),
  }
}

export async function runMemoryAdd(
  params: MemoryAddParams,
  context: ToolContext,
  wiring: ToolWiring,
): Promise<MemoryAddResponse> {
  const operation = wiring.sessions.currentOperation(
    context.sessionID,
    wiring.paths,
    wiring.workingFolder,
    context.signal,
  )
  if (!operation) return answerOf(noSessionAnswer())
  const { scope, folder, statement, type, body, dontForget } = params
  const result = await addMemory({ scope, folder, draft: { statement, type, body, dontForget } }, operation)
  const answer = answerOf(respondTo(result))
  if (!result.succeeded) return answer
  return { ...answer, metadata: { vault: result.output.scope, path: result.output.notePath } }
}
