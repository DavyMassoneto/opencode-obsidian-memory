import { DatabaseSync } from "node:sqlite"

import Type from "typebox"
import { Value } from "typebox/value"

import {
  type ObservationsConsolidated,
  ObservationsConsolidatedSchema,
  ObservationsRecordedSchema,
  type ObservationsRectified,
  ObservationsRectifiedSchema,
  type StoredObservation,
} from "#src/domain"

const StoredRectifiedSchema = Type.Object({
  type: Type.Literal("rectified"),
  data: ObservationsRectifiedSchema,
})

const StoredConsolidatedSchema = Type.Object({
  type: Type.Literal("consolidated"),
  data: ObservationsConsolidatedSchema,
})

const AllPagesReadSchema = Type.Object({ allPagesRead: Type.Literal(true) }, { additionalProperties: true })

const EnvelopeSchema = Type.Object({ type: Type.String() }, { additionalProperties: true })

interface CycleRow {
  readonly key: string
  readonly type: string
  readonly value: string
}

export interface CycleNamespaceRow {
  readonly key: string
  readonly namespace: string
  readonly type: string
  readonly allPagesRead: boolean
}

export class MemoryStore {
  #database: DatabaseSync
  #prefix: string

  constructor(database: DatabaseSync, prefix: string) {
    this.#database = database
    this.#prefix = prefix
  }

  static open(dbPath: string, sessionID: string): MemoryStore {
    const database = new DatabaseSync(dbPath)
    database.exec("PRAGMA busy_timeout = 10000")
    const prefix = pluginPrefixOf(database, sessionID)
    return new MemoryStore(database, prefix)
  }

  static openForPlugin(dbPath: string, pluginID: string): MemoryStore {
    const database = new DatabaseSync(dbPath)
    database.exec("PRAGMA busy_timeout = 10000")
    const encoded = Array.from(pluginID, (character) => character.charCodeAt(0).toString(16).padStart(4, "0"))
    return new MemoryStore(database, `plugin:${encoded.join("")}:`)
  }

  cycleKey(sessionID: string, sequence: number): string {
    return `${this.#prefix}session/${sessionID}/cycle/${String(sequence).padStart(6, "0")}`
  }

  values(sessionID: string): CycleRow[] {
    const rows = this.#database
      .prepare("SELECT key, value FROM kv WHERE key LIKE ? ORDER BY key ASC")
      .all(`${this.#prefix}session/${sessionID}/cycle/%`)
    const values: CycleRow[] = []
    for (const row of rows) {
      const key = row.key
      const value = row.value
      if (typeof key !== "string" || typeof value !== "string") continue
      const parsed = JSON.parse(value)
      if (!Value.Check(EnvelopeSchema, parsed)) continue
      values.push({ key, type: parsed.type, value })
    }
    return values
  }

  cycleRowsByNamespace(sessionID: string): CycleNamespaceRow[] {
    const rows = this.#database
      .prepare("SELECT key, value FROM kv WHERE key LIKE ? ORDER BY key ASC")
      .all(`%session/${sessionID}/cycle/%`)
    const found: CycleNamespaceRow[] = []
    for (const row of rows) {
      const key = row.key
      const value = row.value
      if (typeof key !== "string" || typeof value !== "string") continue
      const parsed = JSON.parse(value)
      if (!Value.Check(EnvelopeSchema, parsed)) continue
      const namespace = key.slice(0, key.indexOf("session/"))
      const allPagesRead = Value.Check(AllPagesReadSchema, parsed)
      found.push({ key, namespace, type: parsed.type, allPagesRead })
    }
    return found
  }

  append(sessionID: string, sequence: number, envelope: string): void {
    const now = Date.now()
    this.#database
      .prepare("INSERT INTO kv (key, value, time_created, time_updated) VALUES (?, ?, ?, ?)")
      .run(this.cycleKey(sessionID, sequence), envelope, now, now)
  }

  nextSequence(sessionID: string): number {
    const rows = this.#database
      .prepare("SELECT key FROM kv WHERE key LIKE ? ORDER BY key DESC LIMIT 1")
      .all(`${this.#prefix}session/${sessionID}/cycle/%`)
    const [newest] = rows
    if (!newest || typeof newest.key !== "string") return 1
    const parts = newest.key.split("/")
    const last = parts[parts.length - 1]
    if (typeof last !== "string") return 1
    const parsed = Number.parseInt(last, 10)
    if (Number.isNaN(parsed)) return 1
    return parsed + 1
  }

  seedObservations(
    sessionID: string,
    fromId: string,
    coversUpToId: string,
    observations: readonly StoredObservation[],
  ): string {
    const sequence = this.nextSequence(sessionID)
    const data = { fromId, coversUpToId, observations: [...observations] }
    if (!Value.Check(ObservationsRecordedSchema, data)) {
      throw new Error(`the seeded observations do not match the recorded shape: ${JSON.stringify(data)}`)
    }
    this.append(sessionID, sequence, JSON.stringify({ type: "observations", data }))
    return this.cycleKey(sessionID, sequence).slice(this.#prefix.length)
  }

  rectified(sessionID: string): ObservationsRectified[] {
    const found: ObservationsRectified[] = []
    for (const row of this.values(sessionID)) {
      if (row.type !== "rectified") continue
      const parsed = JSON.parse(row.value)
      if (!Value.Check(StoredRectifiedSchema, parsed)) continue
      found.push(parsed.data)
    }
    return found
  }

  consolidated(sessionID: string): ObservationsConsolidated[] {
    const found: ObservationsConsolidated[] = []
    for (const row of this.values(sessionID)) {
      if (row.type !== "consolidated") continue
      const parsed = JSON.parse(row.value)
      if (!Value.Check(StoredConsolidatedSchema, parsed)) continue
      found.push(parsed.data)
    }
    return found
  }

  close(): void {
    this.#database.close()
  }
}

export function cycleNamespaceRows(databasePath: string, sessionID: string): CycleNamespaceRow[] {
  const store = MemoryStore.open(databasePath, sessionID)
  try {
    return store.cycleRowsByNamespace(sessionID)
  } finally {
    store.close()
  }
}

function pluginPrefixOf(database: DatabaseSync, sessionID: string): string {
  const rows = database.prepare("SELECT key FROM kv WHERE key LIKE ?").all(`%session/${sessionID}/%`)
  for (const row of rows) {
    const key = row.key
    if (typeof key !== "string") continue
    const end = key.indexOf("session/")
    if (end > 0) return key.slice(0, end)
  }
  throw new Error(`the database holds no plugin key for the session ${sessionID}`)
}
