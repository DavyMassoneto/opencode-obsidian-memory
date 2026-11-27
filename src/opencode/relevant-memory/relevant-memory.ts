import type { UiPort } from "#src/opencode/ui"
import type { ToolWiring } from "#src/opencode/wiring"
import type { JevSource } from "#src/usecases"
import { retrieveMemory } from "#src/usecases"
import { promptKey } from "./inject.ts"
import type { TurnMemory, UserPrompt } from "./types.ts"

export class RelevantMemory {
  #wiring: ToolWiring
  #jev: JevSource
  #ui: UiPort
  #turns = new Map<string, TurnMemory>()
  #told = new Set<string>()

  constructor(wiring: ToolWiring, jev: JevSource, ui: UiPort) {
    this.#wiring = wiring
    this.#jev = jev
    this.#ui = ui
  }

  async textFor(sessionId: string, prompt: UserPrompt): Promise<string | null> {
    const key = promptKey(prompt)
    const cached = this.#turns.get(sessionId)
    if (cached && cached.key === key) return cached.text
    const text = await this.#retrieve(sessionId, prompt)
    this.#turns.set(sessionId, { key, text })
    return text
  }

  forget(sessionId: string): void {
    this.#turns.delete(sessionId)
  }

  clear(): void {
    this.#turns.clear()
    this.#told.clear()
  }

  notices(): string[] {
    return [...this.#told]
  }

  async #retrieve(sessionId: string, prompt: UserPrompt): Promise<string | null> {
    const entry = this.#wiring.sessions.current(sessionId)
    if (!entry) return null
    const operation = this.#wiring.sessions.currentOperation(
      sessionId,
      this.#wiring.paths,
      this.#wiring.workingFolder,
      undefined,
    )
    if (!operation) return null
    const result = await retrieveMemory({ message: prompt.text }, operation, { jev: this.#jev, loaded: entry.loaded })
    if (!result.succeeded) return null
    await this.#show(result.output.notices, sessionId)
    return result.output.text
  }

  async #show(notices: readonly string[], sessionId: string): Promise<void> {
    for (const notice of notices) {
      if (this.#told.has(notice)) continue
      this.#told.add(notice)
      await this.#ui.notify(sessionId, notice, "warning")
    }
  }
}
