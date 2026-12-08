import { Clock } from "../services/clock.ts";
import { join, resolve } from "node:path";
import { MemoryIndex, type Replacement } from "../services/index.ts";
import { Configuration, containingProject, type Config } from "../services/config.ts";
import { Vault, notePath, revision, shellInvocation, validateContent, vaultToolPaths, writeNote, type Note, type Metadata } from "../services/vault.ts";
import { refreshVault } from "./vault-assets.ts";

export { noteType } from "../services/vault.ts";

export function memoryNotes(privateDirectory: string, directory: string, platform: "linux" | "darwin" | "win32") {
  return new MemoryNotes(new Configuration(privateDirectory, platform), directory);
}

export type Scope = "global" | "project";
export type AddNote = {
  vault: Scope;
  folder: string;
  statement: string;
  type: Metadata["type"];
  body: string;
  dontForget?: boolean;
};
export type UpdateNote = {
  body?: string;
  type?: Metadata["type"];
  dontForget?: boolean;
};

export class MemoryNotes {
  constructor(readonly configuration: Configuration, readonly directory: string, readonly clock = new Clock()) {}

  private async refresh(vault: Vault): Promise<void> {
    await refreshVault(vault, this.configuration.directory);
  }

  async guard(tool: string, input: unknown): Promise<void> {
    const paths = vaultToolPaths(tool, input);
    if (!paths.length) return;
    const snapshot = await this.configuration.read();
    if (!snapshot.config) return;
    const roots = [snapshot.config.global.vault, ...snapshot.config.projects.map((project) => project.vault)];
    const shell = tool === "shell" ? shellInvocation(input) : undefined;
    const directory = shell ? resolve(this.directory, shell.workdir ?? ".") : this.directory;
    for (const root of roots) {
      const vault = new Vault(root);
      for (const path of paths) {
        if (await vault.references(path, directory, this.configuration.platform, shell?.paths)) {
          throw new Error("Vault files are reachable only through memory_search and memory_get, never with file tools or the shell.");
        }
      }
    }
  }

  async vault(scope: Scope): Promise<{ vault: Vault; config: Config }> {
    const snapshot = await this.configuration.read();
    if (!snapshot.config) throw new Error("Memory is off: ask the user to run /memory-setup");
    const config = snapshot.config;
    if (scope === "global") return { vault: new Vault(config.global.vault), config };
    const project = containingProject(config, this.directory, this.configuration.platform);
    if (!project) throw new Error("No project vault is registered for this folder");
    return { vault: new Vault(project.vault), config };
  }

  async add(input: AddNote) {
    const { vault, config } = await this.vault(input.vault);
    validateContent(input.body, input.statement, config.limits);
    const date = this.clock.day();
    const saved = await vault.create(notePath(input.folder, input.statement), {
      metadata: {
        id: this.clock.id(), type: input.type, created: date, updated: date,
        ...(input.dontForget ? { dontForget: true as const } : {}),
      },
      body: input.body,
    });
    await this.refresh(vault);
    return saved;
  }

  async get(scope: Scope, path: string) {
    const { vault } = await this.vault(scope);
    if (!path.endsWith(".md") || path.endsWith("/index.md") || path === "index.md") {
      await this.refresh(vault);
      return vault.folderIndex(path.endsWith("index.md") ? path.slice(0, -"index.md".length).replace(/\/$/, "") : path);
    }
    return vault.get(path);
  }

  async update(scope: Scope, path: string, input: UpdateNote) {
    const { vault, config } = await this.vault(scope);
    if (input.body !== undefined) validateContent(input.body, undefined, config.limits);
    const snapshot = await vault.get(path);
    const { dontForget, ...metadata } = snapshot.note.metadata;
    const saved = await vault.update(snapshot, {
      body: input.body ?? snapshot.note.body,
      metadata: {
        ...metadata, updated: this.clock.day(), type: input.type ?? metadata.type,
        ...((input.dontForget ?? dontForget) ? { dontForget: true as const } : {}),
      },
    });
    await this.refresh(vault);
    return saved;
  }

  async archive(scope: Scope, path: string) {
    const { vault } = await this.vault(scope);
    const archived = await vault.archive(await vault.get(path), this.clock.day());
    await this.refresh(vault);
    return archived;
  }

  async succeed(scope: Scope, path: string, input: Omit<AddNote, "vault">) {
    const { vault, config } = await this.vault(scope);
    validateContent(input.body, input.statement, config.limits);
    const successorPath = notePath(input.folder, input.statement);
    if (path.startsWith("archive/")) throw new Error("Cannot replace an archived note");
    const request = revision(JSON.stringify({
      path, successorPath, type: input.type, body: input.body, dontForget: input.dontForget === true,
    }));
    const index = new MemoryIndex(join(this.configuration.directory, "index", "memory.sqlite"));
    let completed: { predecessor: Replacement["archive"]; successor: Replacement["successor"] };
    try {
      const current = await vault.maybeGet(path);
      let operation = index.replacement(vault.root, path);
      if (operation?.stage === "completed" && current && current.note.metadata.id !== operation.source.note.metadata.id) operation = undefined;
      if (!operation) {
        if (!current) throw new Error("Original note is missing");
        await vault.assertVacant(`archive/${path}`);
        await vault.assertVacant(successorPath);
        const date = this.clock.day();
        const next: Note = {
          body: input.body,
          metadata: {
            id: this.clock.id(), type: input.type, created: date, updated: date,
            replaces: `[[archive/${path.replace(/\.md$/, "")}]]`,
            ...(input.dontForget ? { dontForget: true as const } : {}),
          },
        };
        const archived: Note = {
          ...current.note,
          metadata: {
            ...current.note.metadata, archived: date, updated: date,
            replacedBy: `[[${successorPath.replace(/\.md$/, "")}]]`,
          },
        };
        operation = {
          request, source: current, stage: "prepared",
          archive: { path: `archive/${path}`, note: archived, revision: revision(writeNote(archived)) },
          successor: { path: successorPath, note: next, revision: revision(writeNote(next)) },
        };
        index.beginReplacement(vault.root, operation);
      }
      if (operation.request !== request) throw new Error("A different replacement already owns this original");
      if (current && current.revision !== operation.source.revision) throw new Error("Original note changed on disk");
      if (!current && !["published", "completed"].includes(operation.stage)) throw new Error("Original note changed or disappeared");
      if (operation.stage === "prepared") {
        await vault.create(operation.archive.path, operation.archive.note);
        operation = index.advanceReplacement(vault.root, operation, "archived");
      }
      const predecessor = await vault.get(operation.archive.path);
      if (predecessor.revision !== operation.archive.revision) throw new Error("Archive publication changed on disk");
      if (operation.stage === "archived") {
        await vault.create(operation.successor.path, operation.successor.note);
        operation = index.advanceReplacement(vault.root, operation, "published");
      }
      const successor = await vault.get(operation.successor.path);
      if (successor.revision !== operation.successor.revision) throw new Error("Successor publication changed on disk");
      if (operation.stage === "published") {
        if (current) await vault.remove(operation.source);
        operation = index.advanceReplacement(vault.root, operation, "completed");
      } else if (current) {
        throw new Error("Original note reappeared after completion");
      }
      completed = { predecessor, successor };
    } finally {
      index.close();
    }
    await this.refresh(vault);
    return completed;
  }

  async search(query: string, scope: Scope | "both") {
    const scopes: Scope[] = scope === "both" ? ["global", "project"] : [scope];
    const hits: { vault: Scope; path: string; type: Metadata["type"]; score: number; body: string }[] = [];
    for (const selected of scopes) {
      if (scope === "both" && selected === "project") {
        const snapshot = await this.configuration.read();
        if (!snapshot.config || !containingProject(snapshot.config, this.directory, this.configuration.platform)) continue;
      }
      const { vault } = await this.vault(selected);
      await this.refresh(vault);
      const index = new MemoryIndex(join(this.configuration.directory, "index", "memory.sqlite"));
      try {
        hits.push(...index.search(vault.root, query).map((hit) => ({ vault: selected, ...hit })));
      } finally {
        index.close();
      }
    }
    return hits.sort((left, right) => right.score - left.score || left.path.localeCompare(right.path));
  }
}
