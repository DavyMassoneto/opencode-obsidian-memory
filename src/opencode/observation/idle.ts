import type { IdleRelease } from "./types.ts"

export class IdleWaiters {
  #waiting = new Map<string, IdleRelease[]>()

  async whenIdle(sessionID: string, inFlight: number, signal: AbortSignal): Promise<void> {
    if (inFlight === 0) return
    if (signal.aborted) return
    const idle = Promise.withResolvers<void>()
    const release = () => {
      signal.removeEventListener("abort", release)
      idle.resolve()
    }
    signal.addEventListener("abort", release, { once: true })
    const waiting = this.#waiting.get(sessionID)
    if (waiting) this.#waiting.set(sessionID, [...waiting, release])
    else this.#waiting.set(sessionID, [release])
    await idle.promise
  }

  releaseAll(sessionID: string): void {
    const waiting = this.#waiting.get(sessionID)
    if (!waiting) return
    this.#waiting.set(sessionID, [])
    for (const release of waiting) release()
  }
}
