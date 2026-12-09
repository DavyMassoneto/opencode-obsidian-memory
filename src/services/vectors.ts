import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";

const vector = z.array(z.number().finite()).length(384);

export class VectorIndex {
  private readonly database: DatabaseSync;

  constructor(path: string) {
    mkdirSync(dirname(path), { recursive: true });
    this.database = new DatabaseSync(path);
    this.database.exec(`
      PRAGMA busy_timeout = 0;
      CREATE TABLE IF NOT EXISTS vectors (
        vault TEXT NOT NULL, path TEXT NOT NULL, revision TEXT NOT NULL,
        model TEXT NOT NULL, value TEXT NOT NULL,
        PRIMARY KEY (vault,path,model)
      );
    `);
  }

  read(vault: string, path: string, revision: string, model: string): number[] | undefined {
    const row = this.database.prepare("SELECT value FROM vectors WHERE vault=? AND path=? AND revision=? AND model=?")
      .get(vault, path, revision, model);
    if (!row) return undefined;
    const encoded = z.object({ value: z.string() }).parse(row).value;
    const values: unknown = JSON.parse(encoded);
    return vector.parse(values);
  }

  save(vault: string, path: string, revision: string, model: string, values: readonly number[]): void {
    this.database.prepare("INSERT INTO vectors VALUES (?,?,?,?,?) ON CONFLICT (vault,path,model) DO UPDATE SET revision=excluded.revision,value=excluded.value")
      .run(vault, path, revision, model, JSON.stringify(vector.parse(values)));
  }

  close(): void {
    this.database.close();
  }
}
