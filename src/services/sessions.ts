import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { emptySessionMemory, sessionMemorySchema, type SessionMemoryState } from "../domain/session.ts";

export * from "../domain/session.ts";
export * from "../domain/conversation.ts";
export * from "../domain/consolidation.ts";

export type SessionSnapshot = { revision: number; state: SessionMemoryState };

export class SessionLedger {
  private readonly database: DatabaseSync;

  constructor(path: string) {
    mkdirSync(dirname(path), { recursive: true });
    this.database = new DatabaseSync(path);
    this.database.exec("PRAGMA busy_timeout=0; CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, revision INTEGER NOT NULL, value TEXT NOT NULL)");
  }

  read(sessionID: string): SessionSnapshot {
    const row = this.database.prepare("SELECT revision,value FROM sessions WHERE id=?").get(sessionID);
    if (!row) return { revision: 0, state: emptySessionMemory() };
    const stored = z.object({ revision: z.number().int().positive(), value: z.string() }).parse(row);
    const value: unknown = JSON.parse(stored.value);
    return { revision: stored.revision, state: sessionMemorySchema.parse(value) };
  }

  save(sessionID: string, expectedRevision: number, state: SessionMemoryState): SessionSnapshot {
    const validated = sessionMemorySchema.parse(state);
    const encoded = JSON.stringify(validated);
    const result = expectedRevision === 0
      ? this.database.prepare("INSERT INTO sessions VALUES (?,?,?) ON CONFLICT(id) DO NOTHING").run(sessionID, 1, encoded)
      : this.database.prepare("UPDATE sessions SET revision=?,value=? WHERE id=? AND revision=?")
        .run(expectedRevision + 1, encoded, sessionID, expectedRevision);
    if (result.changes !== 1) throw new Error("Session memory changed in another operation");
    return this.read(sessionID);
  }

  close(): void {
    this.database.close();
  }
}
