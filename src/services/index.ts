import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { noteType, type Note } from "../domain/note.ts";
import { replacementSchema, type Replacement } from "../domain/replacement.ts";

export * from "../domain/replacement.ts";

const indexedHit = z.object({
  path: z.string(), type: noteType, body: z.string(), score: z.number(),
});

export class MemoryIndex {
  private readonly database: DatabaseSync;

  constructor(path: string) {
    mkdirSync(dirname(path), { recursive: true });
    this.database = new DatabaseSync(path);
    this.database.exec(`
      PRAGMA busy_timeout = 0;
      CREATE TABLE IF NOT EXISTS assets (
        vault TEXT NOT NULL, path TEXT NOT NULL, revision TEXT NOT NULL,
        PRIMARY KEY (vault, path)
      );
      CREATE VIRTUAL TABLE IF NOT EXISTS notes USING fts5(
        vault UNINDEXED, path, type UNINDEXED, body, tokenize = 'unicode61'
      );
      CREATE TABLE IF NOT EXISTS replacements (
        vault TEXT NOT NULL, path TEXT NOT NULL, source_id TEXT NOT NULL,
        stage TEXT NOT NULL, value TEXT NOT NULL,
        PRIMARY KEY (vault,path,source_id)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS pending_replacement
        ON replacements(vault,path) WHERE stage != 'completed';
    `);
  }

  assetRevision(vault: string, path: string): string | undefined {
    const row = this.database.prepare("SELECT revision FROM assets WHERE vault = ? AND path = ?").get(vault, path);
    return row ? z.object({ revision: z.string() }).parse(row).revision : undefined;
  }

  recordAsset(vault: string, path: string, revision: string): void {
    this.database.prepare("INSERT INTO assets VALUES (?, ?, ?) ON CONFLICT (vault,path) DO UPDATE SET revision=excluded.revision")
      .run(vault, path, revision);
  }

  synchronize(vault: string, entries: readonly { path: string; note: Note }[]): void {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      this.database.prepare("DELETE FROM notes WHERE vault = ?").run(vault);
      const insert = this.database.prepare("INSERT INTO notes (vault,path,type,body) VALUES (?, ?, ?, ?)");
      for (const entry of entries) insert.run(vault, entry.path, entry.note.metadata.type, entry.note.body);
      this.database.exec("COMMIT");
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }

  search(vault: string, query: string) {
    const words = query.match(/[\p{L}\p{N}]+/gu) ?? [];
    if (!words.length) return [];
    const expression = [...new Set(words)].map((word) => `"${word}"*`).join(" OR ");
    const rows = this.database.prepare(
      "SELECT path,type,body,-bm25(notes) AS score FROM notes WHERE notes MATCH ? AND vault = ? ORDER BY score DESC,path",
    ).all(expression, vault);
    return z.array(indexedHit).parse(rows);
  }

  close(): void {
    this.database.close();
  }

  replacement(vault: string, path: string): Replacement | undefined {
    const row = this.database.prepare("SELECT value FROM replacements WHERE vault = ? AND path = ? ORDER BY rowid DESC LIMIT 1").get(vault, path);
    if (!row) return undefined;
    const source: unknown = JSON.parse(z.object({ value: z.string() }).parse(row).value);
    return replacementSchema.parse(source);
  }

  beginReplacement(vault: string, replacement: Replacement): void {
    const value = replacementSchema.parse(replacement);
    this.database.prepare("INSERT INTO replacements VALUES (?,?,?,?,?)")
      .run(vault, value.source.path, value.source.note.metadata.id, value.stage, JSON.stringify(value));
  }

  advanceReplacement(vault: string, before: Replacement, stage: Replacement["stage"]): Replacement {
    const next = replacementSchema.parse({ ...before, stage });
    const result = this.database.prepare(
      "UPDATE replacements SET stage=?,value=? WHERE vault=? AND path=? AND source_id=? AND value=?",
    ).run(stage, JSON.stringify(next), vault, before.source.path, before.source.note.metadata.id, JSON.stringify(replacementSchema.parse(before)));
    if (result.changes !== 1) throw new Error("Replacement changed in another operation");
    return next;
  }
}
