import { Schema } from "effect"

import { MEMORY_NOTICE_METADATA_KEY, MEMORY_NOTICE_METADATA_VALUE } from "./constants.ts"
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
  const host = uiHostOf(registry, registration, domain)
  return { port: createUiPort(host), dispose: () => disposeUi(registry, registration) }
}

function uiHostOf(registry: UiRegistry, registration: UiRegistration, domain: UiDomain) {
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
    askQuestions: (sessionID, input) => askQuestionsWith(domain.tool)(sessionID, input),
    postNotice: (sessionID, message, level) => postNotice(domain, sessionID, message, level),
    hasClient: (sessionID) => registry.has(sessionID),
  })
}

async function postNotice(domain: UiDomain, sessionID: string, message: string, level: NotifyLevel): Promise<void> {
  const text = noticeText(message, level)
  await domain.session.synthetic({
    sessionID: sessionIDOf(sessionID),
    text,
    resume: false,
    metadata: { [MEMORY_NOTICE_METADATA_KEY]: MEMORY_NOTICE_METADATA_VALUE },
  })
}

async function disposeUi(registry: UiRegistry, registration: UiRegistration): Promise<void> {
  registry.clear()
  await registration.dispose()
}
