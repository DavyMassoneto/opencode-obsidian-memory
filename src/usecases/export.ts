import { join } from "node:path";
import { VaultArchive } from "../services/archive.ts";
import { Configuration, containingProject } from "../services/config.ts";
import { Vault } from "../services/vault.ts";

export class MemoryExport {
  constructor(readonly configuration: Configuration, readonly directory: string) {}

  async run(folder: string, filename: string): Promise<string> {
    const snapshot = await this.configuration.read();
    if (!snapshot.config) throw new Error("Run /memory-setup first");
    const config = snapshot.config;
    for (const root of [config.global.vault, ...config.projects.map((project) => project.vault)]) {
      if (await new Vault(root).references(join(folder, filename), this.directory, this.configuration.platform)) {
        throw new Error("Export destination must stay outside registered vaults");
      }
    }
    const project = containingProject(config, this.directory, this.configuration.platform);
    const global = await new Vault(config.global.vault).exportEntries();
    const local = project ? await new Vault(project.vault).exportEntries() : [];
    return new VaultArchive().save(folder, filename, [
      ...global.map((entry) => ({ ...entry, path: `global/${entry.path}` })),
      ...local.map((entry) => ({ ...entry, path: `project/${entry.path}` })),
    ]);
  }
}
