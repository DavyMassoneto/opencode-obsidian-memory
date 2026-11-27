import type { ToolWiring } from "#src/opencode/wiring"
import { cycleSettings, loadMemoryMap, renderMemoryMap } from "#src/usecases"

export class MemoryMap {
  #wiring: ToolWiring
  #texts = new Map<string, string>()

  constructor(wiring: ToolWiring) {
    this.#wiring = wiring
  }

  async textOf(sessionID: string): Promise<string> {
    const cached = this.#texts.get(sessionID)
    if (typeof cached === "string") return cached
    const text = await this.#load(sessionID)
    this.#texts.set(sessionID, text)
    return text
  }

  forget(sessionID: string): void {
    this.#texts.delete(sessionID)
  }

  clear(): void {
    this.#texts.clear()
  }

  async #load(sessionID: string): Promise<string> {
    const operation = this.#wiring.sessions.currentOperation(
      sessionID,
      this.#wiring.paths,
      this.#wiring.workingFolder,
      undefined,
    )
    if (!operation) return ""
    const settings = await cycleSettings(operation)
    if (!settings.succeeded) return ""
    if (!settings.output.vaultConfigured) return ""
    const vaults = await loadMemoryMap(operation)
    if (!vaults.succeeded) return ""
    return renderMemoryMap(vaults.output, settings.output.compaction.mapTokens)
  }
}
