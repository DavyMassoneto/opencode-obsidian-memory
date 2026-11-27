import type { StorageDomain } from "@opencode/plugin/promise/storage"
import { Value } from "typebox/value"

import type { SessionRecord } from "#src/usecases"
import { CYCLE_KEY_DIGITS, CYCLE_KEY_HEAD, CYCLE_KEY_MIDDLE } from "./constants.ts"
import {
  StoredConsolidatedSchema,
  StoredConsolidationMetaSchema,
  StoredNoteWrittenSchema,
  StoredObservationsSchema,
  StoredRectifiedSchema,
  StoredRectifyFailedSchema,
  StoredUserWordsSchema,
} from "./schemas.ts"
import type { CycleEntry, WriteRun } from "./types.ts"

function keyPrefixOf(sessionID: string): string {
  return `${CYCLE_KEY_HEAD}${sessionID}${CYCLE_KEY_MIDDLE}`
}

function sequenceOf(sessionID: string, key: string): number {
  const prefix = keyPrefixOf(sessionID)
  if (!key.startsWith(prefix)) return 0
  const parsed = Number.parseInt(key.slice(prefix.length), 10)
  if (Number.isNaN(parsed)) return 0
  return parsed
}

async function runAfter(previous: Promise<void> | undefined, run: WriteRun): Promise<void> {
  if (previous) await previous
  await run()
}

async function settledOnce(promise: Promise<void>): Promise<void> {
  try {
    await promise
  } catch {
    return
  }
}

export class CycleStore {
  #storage: StorageDomain
  #queues = new Map<string, Promise<void>>()

  constructor(storage: StorageDomain) {
    this.#storage = storage
  }

  async records(sessionID: string): Promise<SessionRecord[]> {
    const scanned = await this.#storage.scan({ prefix: keyPrefixOf(sessionID) })
    const records: SessionRecord[] = []
    for (const entry of scanned.entries) {
      const value = entry.value
      if (Value.Check(StoredObservationsSchema, value))
        records.push({ kind: "observations", id: entry.key, data: value.data })
      else if (Value.Check(StoredConsolidatedSchema, value)) {
        records.push({ kind: "consolidated", id: entry.key, data: value.data })
      } else if (Value.Check(StoredConsolidationMetaSchema, value)) {
        records.push({ kind: "consolidation-meta", id: entry.key, data: value.data })
      } else if (Value.Check(StoredNoteWrittenSchema, value)) {
        records.push({ kind: "note-written", id: entry.key, data: value.data })
      } else if (Value.Check(StoredRectifiedSchema, value)) {
        records.push({ kind: "rectified", id: entry.key, data: value.data })
      } else if (Value.Check(StoredUserWordsSchema, value)) {
        records.push({ kind: "user-words", id: entry.key, data: value.data })
      } else if (Value.Check(StoredRectifyFailedSchema, value)) {
        records.push({ kind: "rectify-failed", id: entry.key, data: value.data })
      }
    }
    return records
  }

  async append(sessionID: string, entry: CycleEntry): Promise<void> {
    const previous = this.#queues.get(sessionID)
    const next = runAfter(previous, () => this.#write(sessionID, entry))
    this.#queues.set(sessionID, settledOnce(next))
    await next
  }

  async #write(sessionID: string, entry: CycleEntry): Promise<void> {
    const scanned = await this.#storage.scan({ prefix: keyPrefixOf(sessionID) })
    let highest = 0
    for (const found of scanned.entries) {
      const sequence = sequenceOf(sessionID, found.key)
      if (sequence > highest) highest = sequence
    }
    const key = `${keyPrefixOf(sessionID)}${String(highest + 1).padStart(CYCLE_KEY_DIGITS, "0")}`
    if (entry.kind === "diagnostic") {
      const { source, status, length, head, tail } = entry.data
      await this.#storage.set(key, { type: "diagnostic", data: { source, status, length, head, tail } })
      return
    }
    await this.#storage.set(key, { type: entry.kind, data: entry.data })
  }
}
