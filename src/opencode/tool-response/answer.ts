import { NO_SESSION_NOTICE } from "#src/opencode/session"
import type { ToolAnswer, ToolContent } from "./types.ts"

export function answerOf(answer: ToolAnswer): ToolContent {
  if (answer.failed) throw new Error(answer.text)
  return { content: answer.text }
}

export function noSessionAnswer(): ToolAnswer {
  return { text: NO_SESSION_NOTICE, failed: true }
}
