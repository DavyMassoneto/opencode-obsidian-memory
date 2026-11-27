import { validateAnswer } from "./answers.ts"
import { FORM_ATTEMPTS } from "./constants.ts"
import type { PortQuestion, RawAnswer, UiHost, UiPort } from "./types.ts"

export function createUiPort(host: UiHost): UiPort {
  return {
    ask: (question) => askWithClients(host, question),
    notify: async (sessionID, message, level) => {
      const shown = await host.notifyOverRpc(sessionID, message, level)
      if (!shown) await host.notifyInSession(sessionID, message, level)
    },
    status: async (sessionID, text) => {
      await host.statusOverRpc(sessionID, text)
    },
  }
}

async function askWithClients(host: UiHost, question: PortQuestion): Promise<RawAnswer> {
  const target = host.targetFor(question.sessionID)
  if (!target) return askOverForm(host, question)
  const answer = await host.askOverRpc({ requestID: crypto.randomUUID(), target: target.instance, ...question })
  const validated = validateAnswer(question, answer)
  if (validated.ok) return validated.value
  return askOverForm(host, question)
}

async function askOverForm(host: UiHost, question: PortQuestion): Promise<RawAnswer> {
  for (let attempt = 0; attempt < FORM_ATTEMPTS; attempt += 1) {
    const answer = await host.askOverForm(question)
    const validated = validateAnswer(question, answer)
    if (validated.ok) return validated.value
  }
  return null
}
