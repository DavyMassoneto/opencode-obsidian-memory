import type { ToolContext } from "@opencode/plugin/promise/tool"

import { answerOf, noSessionAnswer, type ToolContent } from "#src/opencode/tool-response"
import type { ToolWiring } from "#src/opencode/wiring"
import { searchMemory } from "#src/usecases"
import { MEMORY_SEARCH_TOOL_DESCRIPTION, MEMORY_SEARCH_TOOL_NAME } from "./constants.ts"
import { respondToSearch } from "./respond.ts"
import { MemorySearchInput } from "./schemas.ts"
import type { MemorySearchParams, MemorySearchTool } from "./types.ts"

export function memorySearchTool(wiring: ToolWiring): MemorySearchTool {
  return {
    name: MEMORY_SEARCH_TOOL_NAME,
    description: MEMORY_SEARCH_TOOL_DESCRIPTION,
    input: MemorySearchInput,
    execute: (input, context) => runMemorySearch(input, context, wiring),
  }
}

export async function runMemorySearch(
  params: MemorySearchParams,
  context: ToolContext,
  wiring: ToolWiring,
): Promise<ToolContent> {
  const request = { query: params.query, vault: params.vault }
  const result = await wiring.sessions.readFresh(
    context.sessionID,
    wiring.paths,
    wiring.workingFolder,
    context.signal,
    (operation) => searchMemory(request, operation),
  )
  if (!result) return answerOf(noSessionAnswer())
  return answerOf(respondToSearch(result))
}
