import { ANSWER_TIMEOUT_MS } from "./constants.ts"
import { formAnswerOf, questionToolInput } from "./questions.ts"
import type { UiRegistry } from "./registry.ts"
import type { AskRequest, NotifyLevel, PortQuestion, RawAnswer, StatusEvent, UiHost, UiHostEvents } from "./types.ts"

export function createUiHost(registry: UiRegistry, events: UiHostEvents): UiHost {
  return {
    targetFor: (sessionID) => registry.targetFor(sessionID),
    askOverRpc: (request) => askOverRpc(registry, events, request),
    askOverForm: (question) => askOverForm(events, question),
    notifyOverRpc: (sessionID, message, level) => notifyOverRpc(registry, events, sessionID, message, level),
    statusOverRpc: (sessionID, text) => statusOverRpc(registry, events, { sessionID, text }),
    notifyInSession: (sessionID, message, level) => events.postNotice(sessionID, message, level),
  }
}

async function askOverRpc(registry: UiRegistry, events: UiHostEvents, request: AskRequest): Promise<RawAnswer> {
  const waiting = registry.wait(request.requestID, ANSWER_TIMEOUT_MS)
  await events.emitAsk(request)
  return waiting
}

async function askOverForm(events: UiHostEvents, question: PortQuestion): Promise<RawAnswer> {
  const answers = await events.askQuestions(question.sessionID, questionToolInput(question))
  return formAnswerOf(question, answers)
}

async function notifyOverRpc(
  registry: UiRegistry,
  events: UiHostEvents,
  sessionID: PortQuestion["sessionID"],
  message: string,
  level: NotifyLevel,
): Promise<boolean> {
  if (!registry.has(sessionID)) return false
  await events.emitNotify({ sessionID, message, level })
  return true
}

async function statusOverRpc(registry: UiRegistry, events: UiHostEvents, status: StatusEvent): Promise<boolean> {
  if (!registry.has(status.sessionID)) return false
  await events.emitStatus(status)
  return true
}
