import { Configuration, normalizedPath, type Config } from "../services/config.ts";
import { Vault } from "../services/vault.ts";
import { refreshVault } from "./vault-assets.ts";

export class VaultSettings {
  constructor(readonly configuration: Configuration) {}

  async configure(config: Config, expectedRevision: string | undefined, mode: "create" | "attach", confirmInvalidJson = false) {
    const validated = await this.configuration.validate(config);
    const before = await this.configuration.inspect();
    if (before.revision !== expectedRevision) throw new Error("Configuration changed on disk");
    if (before.kind === "invalid" && !before.parseable && !confirmInvalidJson) {
      throw new Error("Replacing invalid JSON requires explicit confirmation");
    }
    const vault = new Vault(validated.global.vault);
    await vault.prepare(mode);
    await refreshVault(vault, this.configuration.directory);
    return this.configuration.publish(validated, expectedRevision);
  }

  async registerProject(directory: string, name: string, vaultPath: string, expectedRevision?: string) {
    const snapshot = await this.configuration.read();
    if (!snapshot.config) throw new Error("Run /memory-setup first");
    if (expectedRevision !== undefined && expectedRevision !== snapshot.revision) throw new Error("Configuration changed on disk");
    const sameFolder = (folder: string) =>
      normalizedPath(folder, this.configuration.platform) === normalizedPath(directory, this.configuration.platform);
    const previous = snapshot.config.projects.find((project) => sameFolder(project.folder));
    const project = { name: previous?.name ?? name, folder: directory, vault: vaultPath };
    const config: Config = {
      ...snapshot.config,
      projects: [...snapshot.config.projects.filter((entry) => !sameFolder(entry.folder)), project],
    };
    const validated = await this.configuration.validate(config);
    const vault = new Vault(vaultPath);
    await vault.prepare("create-if-missing");
    await refreshVault(vault, this.configuration.directory);
    await this.configuration.publish(validated, snapshot.revision);
    return project;
  }
}
