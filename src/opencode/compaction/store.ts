import type { StorageDomain } from "@opencode/plugin/promise/storage"

import { BOUNDARY_KEY_DIGITS, BOUNDARY_KEY_HEAD, BOUNDARY_KEY_MIDDLE } from "./constants.ts"
import type { BoundaryRecord } from "./types.ts"

function keyPrefixOf(sessionID: string): string {
  return `${BOUNDARY_KEY_HEAD}${sessionID}${BOUNDARY_KEY_MIDDLE}`
}

function sequenceOf(sessionID: string, key: string): number {
  const prefix = keyPrefixOf(sessionID)
  if (!key.startsWith(prefix)) return 0
  const parsed = Number.parseInt(key.slice(prefix.length), 10)
  if (Number.isNaN(parsed)) return 0
  return parsed
}

export class BoundaryStore {
  #storage: StorageDomain

  constructor(storage: StorageDomain) {
    this.#storage = storage
  }

  async append(sessionID: string, record: BoundaryRecord): Promise<void> {
    const scanned = await this.#storage.scan({ prefix: keyPrefixOf(sessionID) })
    let highest = 0
    for (const entry of scanned.entries) {
      const found = sequenceOf(sessionID, entry.key)
      if (found > highest) highest = found
    }
    const sequence = String(highest + 1).padStart(BOUNDARY_KEY_DIGITS, "0")
    const { expected, actual, at } = record
    await this.#storage.set(`${keyPrefixOf(sessionID)}${sequence}`, { expected, actual, at })
  }
}
