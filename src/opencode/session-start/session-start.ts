import { renderLoadFailure, renderMemoryBlock } from "#src/opencode/memory-block"
import type { ToolWiring } from "#src/opencode/wiring"
import { loadDontForget, trackDontForget } from "#src/usecases"

export class SessionMemory {
  #wiring: ToolWiring
  #blocks = new Map<string, string>()
  #unconfigured = new Set<string>()

  constructor(wiring: ToolWiring) {
    this.#wiring = wiring
  }

  async textOf(sessionId: string): Promise<string> {
    const cached = this.#blocks.get(sessionId)
    if (typeof cached === "string") return cached
    const text = await this.#load(sessionId)
    this.#blocks.set(sessionId, text)
    return text
  }

  unconfigured(sessionId: string): boolean {
    return this.#unconfigured.has(sessionId)
  }

  forget(sessionId: string): void {
    this.#blocks.delete(sessionId)
    this.#unconfigured.delete(sessionId)
  }

  clear(): void {
    this.#blocks.clear()
    this.#unconfigured.clear()
  }

  async #load(sessionId: string): Promise<string> {
    const entry = this.#wiring.sessions.start(sessionId)
    const operation = this.#wiring.sessions.currentOperation(
      sessionId,
      this.#wiring.paths,
      this.#wiring.workingFolder,
      undefined,
    )
    if (!operation) return ""
    try {
      const result = await loadDontForget(operation)
      if (!result.succeeded && result.reason === "not-configured") this.#unconfigured.add(sessionId)
      trackDontForget(entry.loaded, result)
      return renderMemoryBlock(result)
    } catch (error) {
      if (error instanceof Error) return renderLoadFailure(error.message)
      throw error
    }
  }
}
