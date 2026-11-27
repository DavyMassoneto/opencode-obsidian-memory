import type { NotifyLevel, UiPort } from "#src/opencode/ui"
import {
  OBSERVER_FAILED,
  OBSERVER_RETRY_NOTICE,
  OBSERVER_SAVED,
  OBSERVER_STARTED,
  STATUS_OBSERVING,
} from "./constants.ts"

export function observerStartedNotice(chunks: number): string {
  return `${OBSERVER_STARTED} ${chunks} chunk(s).`
}

export function observerSavedNotice(observations: number): string {
  return `${OBSERVER_SAVED} ${observations} observation(s).`
}

export function observerFailureNotice(problems: string[]): string {
  return `${OBSERVER_FAILED} ${problems.join("; ")}. ${OBSERVER_RETRY_NOTICE}`
}

export function notify(ui: UiPort, sessionID: string, message: string, level: NotifyLevel): Promise<void> {
  return ui.notify(sessionID, message, level)
}

export async function showStatus(ui: UiPort, sessionID: string, inFlight: number): Promise<void> {
  if (inFlight > 0) return ui.status(sessionID, STATUS_OBSERVING)
  return ui.status(sessionID, null)
}

export async function quietly(run: Promise<readonly string[]>): Promise<void> {
  try {
    await run
  } catch {
    return
  }
}
