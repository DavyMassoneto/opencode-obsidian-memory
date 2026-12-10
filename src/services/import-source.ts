import { constants } from "node:fs";
import { lstat, open, readdir } from "node:fs/promises";
import { join } from "node:path";
import { textHash } from "../domain/conversation.ts";
export { conversationPages, type ConversationPage } from "../domain/conversation.ts";
export { importedSource, importDrafts, importInstructions, verifyImportPage } from "../domain/import.ts";

export type ImportedFile = { path: string; text: string; revision: string };

export class ImportSource {
  constructor(readonly root: string) {}

  async read(): Promise<ImportedFile[]> {
    const status = await lstat(this.root).catch((error: unknown) => {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
      throw error;
    });
    if (!status) return [];
    if (status.isSymbolicLink() || !status.isDirectory()) throw new Error("Import source must be a directory, not a symlink");
    const files: ImportedFile[] = [];
    const walk = async (folder: string): Promise<void> => {
      const entries = await readdir(join(this.root, folder), { withFileTypes: true });
      for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
        const path = folder ? `${folder}/${entry.name}` : entry.name;
        if (entry.isSymbolicLink()) throw new Error(`Import source contains a symlink: ${path}`);
        if (entry.isDirectory()) await walk(path);
        else if (entry.isFile()) {
          const handle = await open(join(this.root, path), constants.O_RDONLY | constants.O_NOFOLLOW);
          try {
            const bytes = await handle.readFile();
            let text: string;
            try {
              text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
            } catch {
              throw new Error(`Import source is not UTF-8 text: ${path}`);
            }
            files.push({ path, text, revision: textHash(text) });
          } finally {
            await handle.close();
          }
        }
      }
    };
    await walk("");
    return files;
  }

  async verify(snapshot: ImportedFile): Promise<void> {
    const current = (await this.read()).find((file) => file.path === snapshot.path);
    if (!current || current.revision !== snapshot.revision || current.text !== snapshot.text) {
      throw new Error(`Import source changed: ${snapshot.path}`);
    }
  }
}
