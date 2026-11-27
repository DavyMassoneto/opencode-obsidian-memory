import type { ToolContext, ToolDomain } from "@opencode/plugin/promise/tool"
import { SessionMessage } from "@opencode/schema/session-message"
import { Schema } from "effect"

import { QUESTION_TOOL_ID } from "./constants.ts"
import { formAgentID, formCallID, sessionIDOf } from "./ids.ts"
import { QuestionToolAnswers } from "./schemas.ts"
import type { AskQuestions, AskQuestionsOptions, QuestionToolInput } from "./types.ts"

export function askQuestionsWith(tools: ToolDomain, options?: AskQuestionsOptions): AskQuestions {
  return (sessionID, input) => askWithQuestionTool(tools, sessionID, input, options)
}

async function askWithQuestionTool(
  tools: ToolDomain,
  sessionID: string,
  input: QuestionToolInput,
  options?: AskQuestionsOptions,
): Promise<string[][]> {
  const found = (await tools.list()).find((tool) => tool.id === QUESTION_TOOL_ID)
  if (!found) return []
  const answered = await found.execute(input, questionContextOf(sessionID, options))
  if (!Schema.is(QuestionToolAnswers)(answered)) return []
  return answered.output.answers
}

function questionContextOf(sessionID: string, options?: AskQuestionsOptions): ToolContext {
  let signal = new AbortController().signal
  if (options?.signal) signal = options.signal
  return {
    sessionID: sessionIDOf(sessionID),
    agent: formAgentID(),
    messageID: SessionMessage.ID.create(),
    id: formCallID(),
    signal,
    progress: ignoreProgress,
  }
}

async function ignoreProgress(): Promise<void> {}
