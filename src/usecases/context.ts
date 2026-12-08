import { Configuration, containingProject, type Config } from "../services/config.ts";
import { SessionLedger } from "../services/sessions.ts";
import { Tokens } from "../services/tokens.ts";
import { Vault, type Note } from "../services/vault.ts";

export type ContextNote = { vault: "global" | "project"; path: string; note: Note };

export class MemoryContext {
  constructor(readonly configuration: Configuration, readonly directory: string) {}

  async catalog(): Promise<{ config: Config | undefined; notes: ContextNote[] }> {
    const snapshot = await this.configuration.read();
    if (!snapshot.config) return { config: undefined, notes: [] };
    const project = containingProject(snapshot.config, this.directory, this.configuration.platform);
    const roots = [
      { vault: "global" as const, root: snapshot.config.global.vault },
      ...(project ? [{ vault: "project" as const, root: project.vault }] : []),
    ];
    const notes: ContextNote[] = [];
    for (const root of roots) {
      for (const entry of await new Vault(root.root).list()) {
        if (!entry.note.metadata.archived) notes.push({ vault: root.vault, path: entry.path, note: entry.note });
      }
    }
    return { config: snapshot.config, notes };
  }

  private renderMap(notes: readonly ContextNote[], budget: number): string {
    const tokens = new Tokens();
    const entries = [...notes].sort((left, right) =>
      Number(right.note.metadata.dontForget === true) - Number(left.note.metadata.dontForget === true) ||
      left.vault.localeCompare(right.vault) || left.path.localeCompare(right.path));
    const lines: string[] = [];
    for (const entry of entries) {
      const line = `- ${entry.vault}: [[${entry.path}]] — ${entry.note.metadata.type}${entry.note.metadata.dontForget ? " (don't forget)" : ""}`;
      if (tokens.count(["## Memory map", ...lines, line].join("\n")) <= budget) lines.push(line);
    }
    const omitted = entries.length - lines.length;
    if (omitted) {
      const suffix = () => `[${entries.length - lines.length} notes omitted from the map budget]`;
      while (lines.length && tokens.count(["## Memory map", ...lines, suffix()].join("\n")) > budget) lines.pop();
      if (tokens.count(["## Memory map", ...lines, suffix()].join("\n")) <= budget) lines.push(suffix());
    }
    const text = ["## Memory map", ...lines].join("\n");
    return tokens.count(text) <= budget ? text : "";
  }

  async map(): Promise<string> {
    const catalog = await this.catalog();
    return catalog.config ? this.renderMap(catalog.notes, catalog.config.compaction.mapTokens) : "";
  }

  async initial(ledger: SessionLedger, sessionID: string): Promise<string> {
    const catalog = await this.catalog();
    if (!catalog.config) return "";
    const snapshot = ledger.read(sessionID);
    if (snapshot.state.initialContext !== undefined) return snapshot.state.initialContext;
    const pinned = catalog.notes.filter((entry) => entry.note.metadata.dontForget);
    const initialContext = [
      ...(pinned.length ? ["## Don't forget memories", ...pinned.map((entry) =>
        `[${entry.vault}: ${entry.path}; ${entry.note.metadata.type}]\n${entry.note.body}`)] : []),
      this.renderMap(catalog.notes, catalog.config.compaction.mapTokens),
    ].filter(Boolean).join("\n\n");
    ledger.save(sessionID, snapshot.revision, {
      ...snapshot.state, initialContext,
      loaded: [...new Set([...snapshot.state.loaded, ...pinned.map((entry) => `${entry.vault}:${entry.note.metadata.id}`)])],
    });
    return initialContext;
  }
}
