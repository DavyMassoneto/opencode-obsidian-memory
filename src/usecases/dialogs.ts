import { basename } from "node:path";
import { Configuration, changeSetting, modelReference, settingsRows, setupConfig, type Config } from "../services/config.ts";
import { VaultSettings } from "./settings.ts";
import { MemoryExport } from "./export.ts";

export type Question = {
  title: string;
  description: string;
  default?: string;
  options?: readonly { value: string; label: string; description?: string }[];
  custom?: boolean;
};
export type Ask = (question: Question) => Promise<string | undefined>;
export type ChatChoice = { provider: string; id: string; name: string; price?: number };

export class MemoryDialogs {
  constructor(readonly configuration: Configuration, readonly directory: string, readonly ask: Ask) {}

  async setup(models: readonly ChatChoice[], inUse?: Config["observer"]["model"]): Promise<void> {
    const inspection = await this.configuration.inspect();
    if (inspection.kind === "valid") return this.settingsScreen();
    const retained = inspection.kind === "invalid" ? inspection.retained : {};
    const sorted = [...models].sort((left, right) => (left.price ?? Infinity) - (right.price ?? Infinity));
    const selected = sorted.find((model) => model.provider === inUse?.provider && model.id === inUse.id);
    const observerDefault = retained.observer?.model ?? selected ?? sorted[0];
    const memoryDefault = retained.memoryAgent?.model ?? observerDefault;
    if (!observerDefault || !memoryDefault) {
      await this.ask({ title: "Memory setup", description: "No chat model is available. Connect a model in OpenCode, then run /memory-setup again.", options: [{ value: "done", label: "Done" }] });
      return;
    }
    const options = (current: Config["observer"]["model"]) => {
      const choices = sorted.map((model) => ({
        value: `${model.provider}/${model.id}`, label: model.name,
        description: `${model.provider}/${model.id} — ${model.price === undefined ? "price unavailable" : `$${model.price}/million input+output`}`,
      }));
      const value = `${current.provider}/${current.id}`;
      const known = choices.find((choice) => choice.value === value);
      return [known ?? { value, label: value, description: "Configured model; not in the active catalog" }, ...choices.filter((choice) => choice.value !== value)];
    };
    const observer = await this.ask({
      title: "Observer and consolidator model",
      description: inspection.kind === "invalid" ? inspection.problems.join("\n") : "Choose the chat model that reads and consolidates conversation.",
      default: `${observerDefault.provider}/${observerDefault.id}`, options: options(observerDefault), custom: true,
    });
    const observerModel = modelReference(observer?.trim() || `${observerDefault.provider}/${observerDefault.id}`);
    const agent = await this.ask({
      title: "Memory agent model", description: "Choose the chat model used for memory work.",
      default: `${memoryDefault.provider}/${memoryDefault.id}`, options: options(memoryDefault), custom: true,
    });
    const agentModel = modelReference(agent?.trim() || `${memoryDefault.provider}/${memoryDefault.id}`);
    const mode = await this.ask({
      title: "Global vault", description: "Create a new empty folder or attach an existing vault. No existing vault is copied, moved or deleted.",
      options: [{ value: "create", label: "Create" }, { value: "attach", label: "Attach" }],
    });
    if (mode !== "create" && mode !== "attach") return;
    const path = await this.ask({ title: "Global vault path", description: "Enter an absolute folder path.", ...(retained.global ? { default: retained.global.vault } : {}) });
    if (!path) return;
    const confirmation = await this.ask({
      title: "Privacy and publication",
      description: `Conversation pages and imports go to the selected chat models. With Jev, messages and candidate notes go to TypeSafe; local embeddings download model files from Hugging Face. Config contains no credentials.${inspection.kind === "invalid" && !inspection.parseable ? "\nThis will replace invalid JSON in the settings file." : ""}`,
      options: [{ value: "save", label: "Save" }, { value: "cancel", label: "Cancel" }],
    });
    if (confirmation !== "save") return;
    const base = setupConfig(path, observerModel, agentModel);
    const config: Config = {
      global: { vault: path },
      projects: retained.projects ?? base.projects,
      limits: retained.limits ?? base.limits,
      observer: { ...(retained.observer ?? base.observer), model: observerModel },
      compaction: retained.compaction ?? base.compaction,
      consolidator: { ...(retained.consolidator ?? base.consolidator), model: observerModel },
      memoryAgent: { model: agentModel },
      context: retained.context ?? base.context,
      embeddings: retained.embeddings ?? base.embeddings,
      decisionModel: retained.decisionModel ?? base.decisionModel,
    };
    await new VaultSettings(this.configuration).configure(config, inspection.revision, mode, true);
  }

  async initializeProject(): Promise<void> {
    const snapshot = await this.configuration.read();
    if (!snapshot.config) throw new Error("Run /memory-setup first");
    const name = await this.ask({ title: "Project name", description: "Name this project's memory.", default: basename(this.directory) });
    if (!name) return;
    const path = await this.ask({ title: "Project vault path", description: "Enter an absolute vault folder. The previous vault, if any, will stay where it is." });
    if (!path) return;
    await new VaultSettings(this.configuration).registerProject(this.directory, name, path, snapshot.revision);
  }

  async export(): Promise<void> {
    const snapshot = await this.configuration.read();
    if (!snapshot.config) throw new Error("Run /memory-setup first");
    const folder = await this.ask({ title: "Export folder", description: "Save both configured vaults as one zip outside the vaults.", default: this.directory });
    if (!folder) return;
    const filename = await this.ask({ title: "Export filename", description: "Use a .zip filename. Existing exports are never overwritten.", default: "memory.zip" });
    if (!filename) return;
    const path = await new MemoryExport(this.configuration, this.directory).run(folder, filename);
    await this.ask({ title: "Memory export", description: `Saved ${path}`, options: [{ value: "done", label: "Done" }] });
  }

  private async settingsScreen(): Promise<void> {
    for (;;) {
      const snapshot = await this.configuration.read();
      if (!snapshot.config) throw new Error("Configuration was removed while settings were open");
      const config = snapshot.config;
      const rows = settingsRows(config);
      const selected = await this.ask({
        title: "Memory settings", description: "Choose one setting. Done or Escape leaves without another change.",
        options: [...rows.map((row) => ({ value: row.key, label: row.key, description: row.value })), { value: "projects", label: "Projects" }, { value: "done", label: "Done" }],
      });
      if (!selected || selected === "done") return;
      if (selected === "projects") {
        await this.projects(config, snapshot.revision);
        continue;
      }
      const row = rows.find((entry) => entry.key === selected);
      if (!row) throw new Error("Unknown setting selection");
      const answer = await this.ask({ title: selected, description: "Enter the new value. Use none to clear a decision cutoff.", default: row.value });
      if (answer === undefined) continue;
      const changed = changeSetting(config, selected, answer);
      if (selected === "global.vault") {
        const mode = await this.ask({ title: "Vault mode", description: "Create an empty vault or attach an existing one.", options: [{ value: "create", label: "Create" }, { value: "attach", label: "Attach" }] });
        if (mode !== "create" && mode !== "attach") continue;
        await new VaultSettings(this.configuration).configure(changed, snapshot.revision, mode);
      } else await this.configuration.publish(changed, snapshot.revision);
    }
  }

  private async projects(config: Config, revision: string): Promise<void> {
    const name = await this.ask({
      title: "Projects", description: "Select a registered project; its vault will never be moved or deleted.",
      options: config.projects.map((project) => ({ value: project.name, label: project.name, description: project.vault })),
    });
    const project = config.projects.find((entry) => entry.name === name);
    if (!project) return;
    const action = await this.ask({ title: project.name, description: project.folder, options: [{ value: "repoint", label: "Repoint" }, { value: "remove", label: "Remove registration" }] });
    if (action === "remove") {
      await this.configuration.publish({ ...config, projects: config.projects.filter((entry) => entry !== project) }, revision);
    } else if (action === "repoint") {
      const path = await this.ask({ title: "Project vault path", description: "Enter the new absolute vault folder.", default: project.vault });
      if (path) await new VaultSettings(this.configuration).registerProject(project.folder, project.name, path, revision);
    }
  }
}
