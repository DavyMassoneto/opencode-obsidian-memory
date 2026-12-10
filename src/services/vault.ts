import { lstat, mkdir, open, readdir, unlink, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { MissingFrontmatter, readNote, writeNote, type Note } from "../domain/note.ts";
import { namesVault, pathCandidates } from "../domain/guard.ts";
import { containsPath, type Platform } from "../domain/config.ts";
import { vaultAssets } from "../domain/assets.ts";
import { canonicalPath } from "./paths.ts";

export * from "../domain/note.ts";
export * from "../domain/guard.ts";
export * from "../domain/assets.ts";

export type StoredNote = { path: string; note: Note; revision: string };
export type VaultProblem = { path: string; kind: "blank" | "invalid" | "duplicate-id" | "unreadable" | "temporary" | "symlink"; detail: string };
export type BlankNote = { path: string; body: string; revision: string };

export function revision(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

export class Vault {
  constructor(readonly root: string) {}

  async exportEntries(): Promise<{ path: string; bytes: Uint8Array }[]> {
    const root = await lstat(this.root);
    if (root.isSymbolicLink() || !root.isDirectory()) throw new Error("Vault cannot be a symlink");
    const result: { path: string; bytes: Uint8Array }[] = [];
    const walk = async (folder: string): Promise<void> => {
      const entries = await readdir(join(this.root, folder), { withFileTypes: true });
      for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
        const path = folder ? `${folder}/${entry.name}` : entry.name;
        if (entry.isSymbolicLink()) throw new Error(`Cannot export a symlink: ${path}`);
        if (entry.isDirectory()) await walk(path);
        else if (entry.isFile()) {
          const handle = await open(join(this.root, path), constants.O_RDONLY | constants.O_NOFOLLOW);
          try {
            result.push({ path, bytes: await handle.readFile() });
          } finally {
            await handle.close();
          }
        }
      }
    };
    await walk("");
    return result;
  }

  async inspect(includeArchived = true): Promise<{ notes: StoredNote[]; problems: VaultProblem[] }> {
    const notes: StoredNote[] = [];
    const problems: VaultProblem[] = [];
    const walk = async (folder: string): Promise<void> => {
      const entries = await readdir(join(this.root, folder), { withFileTypes: true }).catch(() => undefined);
      if (!entries) {
        problems.push({ path: folder, kind: "unreadable", detail: "Could not list this vault folder" });
        return;
      }
      for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
        const path = folder ? `${folder}/${entry.name}` : entry.name;
        if (entry.isSymbolicLink()) {
          problems.push({ path, kind: "symlink", detail: "Symbolic link was not followed" });
        } else if (entry.isDirectory()) {
          if (entry.name !== "_templates" && (includeArchived || entry.name !== "archive")) await walk(path);
        } else if (entry.isFile() && /\.(?:tmp|lock)$/.test(entry.name)) {
          problems.push({ path, kind: "temporary", detail: "Temporary or locked publication was preserved" });
        } else if (entry.isFile() && entry.name.endsWith(".md") && entry.name !== "index.md") {
          try {
            notes.push(await this.get(path));
          } catch (error) {
            const unreadable = error instanceof Error && "code" in error;
            const blank = error instanceof MissingFrontmatter;
            problems.push({
              path, kind: unreadable ? "unreadable" : blank ? "blank" : "invalid",
              detail: unreadable ? "Could not read this note" : blank ? "Note has no frontmatter" : "Invalid note metadata or YAML frontmatter",
            });
          }
        }
      }
    };
    const root = await lstat(this.root);
    if (root.isSymbolicLink() || !root.isDirectory()) throw new Error("Vault cannot be a symlink");
    await walk("");
    const ids = new Map<string, string>();
    for (const entry of notes) {
      const previous = ids.get(entry.note.metadata.id);
      if (previous) problems.push({ path: entry.path, kind: "duplicate-id", detail: `Same memory id as ${previous}` });
      else ids.set(entry.note.metadata.id, entry.path);
    }
    return { notes, problems };
  }

  async prepare(mode: "create" | "attach" | "create-if-missing"): Promise<void> {
    const status = await lstat(this.root).catch((error: unknown) => {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
      if (mode === "attach") throw new Error("Cannot attach a missing vault");
      return undefined;
    });
    if (status) {
      if (status.isSymbolicLink() || !status.isDirectory()) throw new Error("Vault must be a real directory");
      if (mode === "create" && (await readdir(this.root)).length) throw new Error("New vault directory is not empty");
      return;
    }
    await mkdir(this.root, { recursive: true });
  }

  async assets() {
    const folders: string[] = [];
    const walk = async (folder: string): Promise<void> => {
      folders.push(folder);
      for (const entry of await readdir(join(this.root, folder), { withFileTypes: true })) {
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory() && !["archive", "_templates"].includes(entry.name)) {
          await walk(folder ? `${folder}/${entry.name}` : entry.name);
        }
      }
    };
    await walk("");
    return vaultAssets(await this.list(), folders);
  }

  async asset(path: string, content: string, expected: string | undefined): Promise<boolean> {
    const location = await this.location(path, true);
    const lockPath = `${location}.lock`;
    const lock = await open(lockPath, "wx");
    try {
      if (expected === undefined) {
        return await createAsset(location, content);
      }
      const handle = await open(location, constants.O_RDWR | constants.O_NOFOLLOW).catch((error: unknown) => {
        if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
        throw error;
      });
      if (!handle) return await createAsset(location, content);
      try {
        if (revision(await handle.readFile("utf8")) !== expected) return false;
        const encoded = Buffer.from(content);
        await handle.write(encoded, 0, encoded.length, 0);
        await handle.truncate(encoded.length);
        await handle.sync();
        return true;
      } finally {
        await handle.close();
      }
    } finally {
      await lock.close();
      await unlink(lockPath);
    }
  }

  async folderIndex(folder: string): Promise<{ path: string; content: string }> {
    const path = folder ? `${folder.replace(/\/$/, "")}/index.md` : "index.md";
    const handle = await open(await this.location(path, false), constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      return { path, content: await handle.readFile("utf8") };
    } finally {
      await handle.close();
    }
  }

  async references(text: string, directory: string, platform: Platform, candidates = pathCandidates(text)): Promise<boolean> {
    if (namesVault(text, this.root, directory, platform, candidates)) return true;
    const root = await canonicalPath(this.root);
    if (namesVault(text, root, directory, platform, candidates)) return true;
    for (const candidate of candidates) {
      if (containsPath(root, await canonicalPath(resolve(directory, candidate)), platform)) return true;
    }
    return false;
  }

  async get(path: string): Promise<StoredNote> {
    const location = await this.location(path, false);
    const handle = await open(location, constants.O_RDONLY | constants.O_NOFOLLOW);
    let source: string;
    try {
      source = await handle.readFile("utf8");
    } finally {
      await handle.close();
    }
    return { path, note: readNote(source), revision: revision(source) };
  }

  async create(path: string, note: Note): Promise<StoredNote> {
    const location = await this.location(path, true);
    const lockPath = `${location}.lock`;
    const lock = await open(lockPath, "wx");
    try {
      await writeFile(location, writeNote(note), { flag: "wx" });
      return await this.get(path);
    } finally {
      await lock.close();
      await unlink(lockPath);
    }
  }

  async maybeGet(path: string): Promise<StoredNote | undefined> {
    try {
      return await this.get(path);
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
      throw error;
    }
  }

  async assertVacant(path: string): Promise<void> {
    const location = await this.location(path, true);
    try {
      await lstat(location);
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return;
      throw error;
    }
    throw new Error(`Destination already exists: ${path}`);
  }

  async remove(snapshot: StoredNote): Promise<void> {
    const location = await this.location(snapshot.path, false);
    const lockPath = `${location}.lock`;
    const lock = await open(lockPath, "wx");
    try {
      if ((await this.get(snapshot.path)).revision !== snapshot.revision) throw new Error("Note changed on disk");
      await unlink(location);
    } finally {
      await lock.close();
      await unlink(lockPath);
    }
  }

  async update(snapshot: StoredNote, note: Note): Promise<StoredNote> {
    if (
      note.metadata.id !== snapshot.note.metadata.id ||
      note.metadata.created !== snapshot.note.metadata.created
    ) throw new Error("Cannot change note identity");
    return this.replaceNote(snapshot.path, snapshot.revision, note);
  }

  async blank(path: string): Promise<BlankNote> {
    const handle = await open(await this.location(path, false), constants.O_RDONLY | constants.O_NOFOLLOW);
    let source: string;
    try {
      source = await handle.readFile("utf8");
    } finally {
      await handle.close();
    }
    try {
      readNote(source);
    } catch (error) {
      if (error instanceof MissingFrontmatter) return { path, body: source, revision: revision(source) };
      throw error;
    }
    throw new Error("Note already has frontmatter");
  }

  async completeBlank(snapshot: BlankNote, note: Note): Promise<StoredNote> {
    const current = await this.blank(snapshot.path);
    if (current.revision !== snapshot.revision) throw new Error("Blank note changed on disk");
    return this.replaceNote(snapshot.path, snapshot.revision, note);
  }

  private async replaceNote(path: string, expectedRevision: string, note: Note): Promise<StoredNote> {
    const encoded = Buffer.from(writeNote(note));
    const location = await this.location(path, false);
    const lockPath = `${location}.lock`;
    const lock = await open(lockPath, "wx");
    try {
      const handle = await open(location, constants.O_RDWR | constants.O_NOFOLLOW);
      try {
        const source = await handle.readFile("utf8");
        if (revision(source) !== expectedRevision) throw new Error("Note changed on disk");
        await handle.write(encoded, 0, encoded.length, 0);
        await handle.truncate(encoded.length);
        await handle.sync();
      } finally {
        await handle.close();
      }
    } finally {
      await lock.close();
      await unlink(lockPath);
    }
    return this.get(path);
  }

  async archive(snapshot: StoredNote, date: string): Promise<StoredNote> {
    if (snapshot.path.startsWith("archive/")) throw new Error("Note already archived");
    const location = await this.location(snapshot.path, false);
    const lockPath = `${location}.lock`;
    const lock = await open(lockPath, "wx");
    const destination = `archive/${snapshot.path}`;
    try {
      const current = await this.get(snapshot.path);
      if (current.revision !== snapshot.revision) throw new Error("Note changed on disk");
      const archived = await this.create(destination, {
        ...current.note,
        metadata: { ...current.note.metadata, archived: date, updated: date },
      });
      if ((await this.get(snapshot.path)).revision !== snapshot.revision) {
        throw new Error(`Note changed on disk; archive publication preserved at ${destination}`);
      }
      await unlink(location);
      return archived;
    } finally {
      await lock.close();
      await unlink(lockPath);
    }
  }

  async list(): Promise<StoredNote[]> {
    return (await this.inspect(false)).notes;
  }

  private async location(path: string, createParents: boolean): Promise<string> {
    const segments = path.split("/");
    if (
      !isAbsolute(this.root) || !(path.endsWith(".md") || path === "Memory.base") ||
      segments.some((part) => !part || part === "." || part === ".." || /[\\:\u0000]/u.test(part))
    ) throw new Error("Unsafe vault path");
    const rootStat = await lstat(this.root);
    if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) throw new Error("Vault cannot be a symlink");
    let parent = this.root;
    for (const segment of segments.slice(0, -1)) {
      parent = join(parent, segment);
      if (createParents) await mkdir(parent, { recursive: true });
      const stat = await lstat(parent);
      if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error("Vault path contains symlink");
    }
    const target = join(this.root, path);
    if (dirname(target) !== parent) throw new Error("Unsafe vault parent");
    return target;
  }
}

async function createAsset(location: string, content: string): Promise<boolean> {
  try {
    await writeFile(location, content, { flag: "wx" });
    return true;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "EEXIST") return false;
    throw error;
  }
}

