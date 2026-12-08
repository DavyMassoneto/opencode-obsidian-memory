import { mkdir, writeFile } from "node:fs/promises";
import { basename, isAbsolute, join } from "node:path";
import { Zip, ZipDeflate } from "fflate";

export type ArchiveEntry = { path: string; bytes: Uint8Array };

export class VaultArchive {
  async save(folder: string, filename: string, entries: readonly ArchiveEntry[]): Promise<string> {
    if (!isAbsolute(folder) || basename(filename) !== filename || /[\\:\u0000]/u.test(filename) || !filename.endsWith(".zip")) {
      throw new Error("Export requires an absolute folder and a local .zip filename");
    }
    const chunks: Uint8Array[] = [];
    const archive = new Zip((error, data) => {
      if (error) throw error;
      chunks.push(data);
    });
    const paths = new Set<string>();
    for (const entry of entries) {
      if (
        paths.has(entry.path) || entry.path.startsWith("/") || /[\\:\u0000]/u.test(entry.path) ||
        entry.path.split("/").some((part) => !part || part === "." || part === "..")
      ) throw new Error("Unsafe or duplicate zip entry path");
      paths.add(entry.path);
      const compressed = new ZipDeflate(entry.path, { level: 6 });
      archive.add(compressed);
      compressed.push(entry.bytes, true);
    }
    archive.end();
    await mkdir(folder, { recursive: true });
    const path = join(folder, filename);
    await writeFile(path, Buffer.concat(chunks), { flag: "wx" });
    return path;
  }
}
