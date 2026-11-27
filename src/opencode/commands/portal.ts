import type { UiPort } from "#src/opencode/ui"
import type { RegistrationContext } from "#src/usecases"
import type { CommandUi, CommandWiring } from "./types.ts"

export function registrationOf(wiring: CommandWiring, sessionID: string): RegistrationContext {
  return wiring.sessions.registrationFlow(sessionID, wiring.paths, wiring.workingFolder).registration
}

export function commandUi(port: UiPort): CommandUi {
  return {
    select: (sessionID, title, options) => pickOption(port, sessionID, title, options),
    input: (sessionID, title, value) => typeText(port, sessionID, title, value),
    confirm: (sessionID, title, message) => confirmOnce(port, sessionID, title, message),
    notify: (sessionID, message, level) => port.notify(sessionID, message, level),
    status: (sessionID, text) => port.status(sessionID, text),
  }
}

async function pickOption(
  port: UiPort,
  sessionID: string,
  title: string,
  options: readonly string[],
): Promise<string | null> {
  const answer = await port.ask({
    sessionID,
    kind: "select",
    title,
    message: "",
    options: options.map((option) => ({ value: option, title: option })),
  })
  if (typeof answer === "string") return answer
  return null
}

async function typeText(port: UiPort, sessionID: string, title: string, value: string): Promise<string | null> {
  const answer = await port.ask({ sessionID, kind: "input", title, message: value, options: [] })
  if (typeof answer === "string") return answer
  return null
}

async function confirmOnce(port: UiPort, sessionID: string, title: string, message: string): Promise<boolean> {
  const answer = await port.ask({ sessionID, kind: "confirm", title, message, options: [] })
  if (typeof answer === "boolean") return answer
  return false
}
