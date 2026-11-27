import {
  checkLocalModel,
  createLocalSemantic,
  type LocalSemantic,
  type SemanticPort,
  type SemanticSource,
} from "#src/usecases"
import { MODEL_INVALID, REMOTE_UNAVAILABLE, SESSION_CLOSED } from "./constants.ts"

export class SemanticRuntime {
  #local: LocalSemantic | null = null
  #opening: Promise<SemanticPort> | null = null
  #lifetime = new AbortController()
  #cachePath: string

  constructor(cachePath: string) {
    this.#cachePath = cachePath
  }

  readonly source: SemanticSource = async (configuration) => {
    if (configuration.provider === "local") return this.#localPort()
    return { available: false, reason: `${REMOTE_UNAVAILABLE}: ${configuration.provider}` }
  }

  async shutdown(): Promise<void> {
    const local = this.#local
    this.#lifetime.abort()
    this.#opening = null
    this.#local = null
    if (!local) return
    await local.dispose()
  }

  async #localPort(): Promise<SemanticPort> {
    if (this.#local) return this.#local.port
    const { signal } = this.#lifetime
    if (signal.aborted) return { available: false, reason: SESSION_CLOSED }
    if (!this.#opening) this.#opening = this.#openLocalPort(signal)
    return this.#opening
  }

  async #openLocalPort(signal: AbortSignal): Promise<SemanticPort> {
    try {
      const status = await checkLocalModel(this.#cachePath, signal)
      if (signal.aborted) return { available: false, reason: SESSION_CLOSED }
      if (status === "invalid") return { available: false, reason: MODEL_INVALID }
      this.#local = createLocalSemantic({ cachePath: this.#cachePath })
      this.#opening = null
      return this.#local.port
    } catch (error) {
      this.#opening = null
      if (signal.aborted) return { available: false, reason: SESSION_CLOSED }
      throw error
    }
  }
}
