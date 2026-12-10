import { join } from "node:path";
import { Configuration, containingProject } from "../services/config.ts";
import { LocalEmbeddings } from "../services/embeddings.ts";
import { VectorIndex } from "../services/vectors.ts";
import { revision, writeNote } from "../services/vault.ts";
import { MemoryContext } from "./context.ts";
import { MemoryNotes, type Scope } from "./notes.ts";

export class SemanticSearch {
  constructor(readonly configuration: Configuration, readonly directory: string) {}

  async search(query: string, scope: Scope | "both") {
    const snapshot = await this.configuration.read();
    const config = snapshot.config;
    if (!config) throw new Error("Memory is off: ask the user to run /memory-setup");
    if (scope === "project" && !containingProject(config, this.directory, this.configuration.platform)) {
      throw new Error("No project vault is registered for this folder");
    }
    if (config.embeddings.provider !== "local") throw new Error(`Embeddings provider ${config.embeddings.provider} is not connected; no provider was substituted`);
    if (!query.trim()) return [];
    const catalog = await new MemoryContext(this.configuration, this.directory).catalog();
    const entries = catalog.notes.filter((entry) => scope === "both" || entry.vault === scope);
    if (!entries.length) return [];
    const lexical = await new MemoryNotes(this.configuration, this.directory).search(query, scope);
    const embeddings = new LocalEmbeddings(join(this.configuration.directory, "models"));
    const index = new VectorIndex(join(this.configuration.directory, "index", "memory.sqlite"));
    const model = `${config.embeddings.model}:q8:mean:normalized:passage`;
    try {
      const queryVector = await embeddings.embed(query, "query");
      const hits = [];
      for (const entry of entries) {
        const vault = entry.vault === "global" ? config.global.vault :
          containingProject(config, this.directory, this.configuration.platform)?.vault;
        if (!vault) throw new Error("Project registration changed during semantic search");
        const hash = revision(writeNote(entry.note));
        let values = index.read(vault, entry.path, hash, model);
        if (!values) {
          values = await embeddings.embed(`${entry.path}\n${entry.note.body}`, "passage");
          index.save(vault, entry.path, hash, model, values);
        }
        const literalMatch = `${entry.path}\n${entry.note.body}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
        const score = values.reduce((sum, value, position) => sum + value * (queryVector[position] ?? 0), 0) +
          (literalMatch ? lexical.find((hit) => hit.vault === entry.vault && hit.path === entry.path)?.score ?? 0 : 0);
        hits.push({ vault: entry.vault, path: entry.path, type: entry.note.metadata.type, body: entry.note.body, score });
      }
      if ((await this.configuration.read()).revision !== snapshot.revision) throw new Error("Configuration changed during semantic search");
      const current = (await new MemoryContext(this.configuration, this.directory).catalog()).notes
        .filter((entry) => scope === "both" || entry.vault === scope);
      if (JSON.stringify(entries.map((entry) => [entry.vault, entry.path, revision(writeNote(entry.note))])) !==
        JSON.stringify(current.map((entry) => [entry.vault, entry.path, revision(writeNote(entry.note))]))) {
        throw new Error("Vault notes changed during semantic search");
      }
      return hits.sort((left, right) => right.score - left.score || left.path.localeCompare(right.path));
    } finally {
      index.close();
      await embeddings.close();
    }
  }
}
