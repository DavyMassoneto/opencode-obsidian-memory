import type { ClientHello, PendingAnswer, RawAnswer, SeenClient } from "./types.ts"

export class UiRegistry {
  #clients = new Map<string, SeenClient>()
  #pending = new Map<string, PendingAnswer>()
  #sequence = 0

  hello(hello: ClientHello): void {
    this.#sequence += 1
    this.#clients.set(hello.instance, { hello, seen: this.#sequence })
  }

  targetFor(sessionID: string): ClientHello | null {
    let found: SeenClient | null = null
    for (const client of this.#clients.values()) {
      if (client.hello.sessionID !== sessionID) continue
      if (!found || client.seen > found.seen) found = client
    }
    if (!found) return null
    return found.hello
  }

  has(sessionID: string): boolean {
    const target = this.targetFor(sessionID)
    if (!target) return false
    return true
  }

  wait(requestID: string, timeoutMs: number): Promise<RawAnswer> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.#pending.delete(requestID)
        resolve(null)
      }, timeoutMs)
      this.#pending.set(requestID, {
        resolve: (value) => {
          clearTimeout(timer)
          resolve(value)
        },
      })
    })
  }

  answer(requestID: string, value: RawAnswer): boolean {
    const pending = this.#pending.get(requestID)
    if (!pending) return false
    this.#pending.delete(requestID)
    pending.resolve(value)
    return true
  }

  clear(): void {
    this.#clients.clear()
    for (const [, pending] of this.#pending) pending.resolve(null)
    this.#pending.clear()
  }
}
