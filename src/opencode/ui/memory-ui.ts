import { Schema } from "effect"

import { NOTICE_ACKNOWLEDGE, NOTICE_HEADER } from "./constants.ts"
import { askQuestionsWith } from "./form.ts"
import { createUiHost } from "./host.ts"
import { sessionIDOf } from "./ids.ts"
import { noticeText } from "./notice-text.ts"
import { createUiPort } from "./port.ts"
import { UiRegistry } from "./registry.ts"
import { memoryUiRpc } from "./rpc.ts"
import { AnswerInput, ClientHelloInput } from "./schemas.ts"
import type { MemoryUi, NotifyLevel, UiDomain, UiRegistration } from "./types.ts"

export async function memoryUi(domain: UiDomain): Promise<MemoryUi> {
  const registry = new UiRegistry()
  const notices = new Map<string, AbortController>()
  const registration = await domain.rpc.register(memoryUiRpc(), {
    hello: async (input) => {
      if (!Schema.is(ClientHelloInput)(input)) return { ok: false }
      registry.hello(input)
      return { ok: true }
    },
    answer: async (input) => {
      if (!Schema.is(AnswerInput)(input)) return { ok: false }
      return { ok: registry.answer(input.requestID, input.value) }
    },
  })
  const host = uiHostOf(registry, registration, domain, notices)
  return { port: createUiPort(host), dispose: () => disposeUi(registry, registration, notices) }
}

function uiHostOf(
  registry: UiRegistry,
  registration: UiRegistration,
  domain: UiDomain,
  notices: Map<string, AbortController>,
) {
  return createUiHost(registry, {
    emitAsk: (event) =>
      registration.events.emit("ask", {
        requestID: event.requestID,
        target: event.target,
        sessionID: event.sessionID,
        kind: event.kind,
        title: event.title,
        message: event.message,
        options: event.options,
      }),
    emitNotify: (event) =>
      registration.events.emit("notify", {
        sessionID: event.sessionID,
        message: event.message,
        level: event.level,
      }),
    emitStatus: (event) => registration.events.emit("status", { sessionID: event.sessionID, text: event.text }),
    askQuestions: (sessionID, input) => {
      skipNoticeForm(notices, sessionID)
      return askQuestionsWith(domain.tool)(sessionID, input)
    },
    postNotice: (sessionID, message, level) => postNotice(domain, notices, sessionID, message, level),
    hasClient: (sessionID) => registry.has(sessionID),
  })
}

async function postNotice(
  domain: UiDomain,
  notices: Map<string, AbortController>,
  sessionID: string,
  message: string,
  level: NotifyLevel,
): Promise<void> {
  const text = noticeText(message, level)
  await domain.session.synthetic({ sessionID: sessionIDOf(sessionID), text, resume: false })
  skipNoticeForm(notices, sessionID)
  const controller = new AbortController()
  notices.set(sessionID, controller)
  acknowledgeInForm(domain, controller, sessionID, text)
}

function acknowledgeInForm(domain: UiDomain, controller: AbortController, sessionID: string, text: string): void {
  const asked = askQuestionsWith(domain.tool, { signal: controller.signal })(sessionID, {
    questions: [{ question: text, header: NOTICE_HEADER, options: [{ label: NOTICE_ACKNOWLEDGE }] }],
  })
  asked.then(ignoreNoticeAnswer, ignoreNoticeProblem)
}

function skipNoticeForm(notices: Map<string, AbortController>, sessionID: string): void {
  const controller = notices.get(sessionID)
  if (!controller) return
  controller.abort()
  notices.delete(sessionID)
}

function ignoreNoticeAnswer(): void {}

function ignoreNoticeProblem(): void {}

async function disposeUi(
  registry: UiRegistry,
  registration: UiRegistration,
  notices: Map<string, AbortController>,
): Promise<void> {
  for (const controller of notices.values()) controller.abort()
  notices.clear()
  registry.clear()
  await registration.dispose()
}
