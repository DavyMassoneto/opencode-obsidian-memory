import { Clock } from "../services/clock.ts";
import { Configuration, containingProject } from "../services/config.ts";
import { Vault, noteType, validateContent } from "../services/vault.ts";
import type { Ask } from "./dialogs.ts";
import { refreshVault } from "./vault-assets.ts";
import { diagnoseDecision } from "./decision-diagnostic.ts";

export type AvailableModel = { provider: string; id: string; kind: "chat" | "decision" };
export type CompactionFacts = { keepTokens: number; auto: boolean; source: string };

export class MemoryDoctor {
  constructor(readonly configuration: Configuration, readonly directory: string, readonly ask: Ask, readonly clock = new Clock()) {}

  async run(models: readonly AvailableModel[], compaction: CompactionFacts, pluginIDs: readonly string[]): Promise<void> {
    const inspection = await this.configuration.inspect();
    const lines = [`Configuration: ${this.configuration.path}`, `Configuration status: ${inspection.kind}`];
    if (inspection.kind === "invalid") lines.push(...inspection.problems);
    lines.push(`OpenCode compaction.keep.tokens: ${compaction.keepTokens} (${compaction.source})`, `OpenCode compaction.auto: ${compaction.auto}`);
    const competing = pluginIDs.filter((id) => id !== "opencode-obsidian-memory" && id.includes("observational-memory"));
    for (const id of competing) lines.push(`Competing compaction plugin: ${id}`);
    const blanks: { vault: Vault; path: string }[] = [];
    if (inspection.kind === "valid") {
      const config = inspection.config;
      const project = containingProject(config, this.directory, this.configuration.platform);
      const scopes = [{ name: "global", path: config.global.vault }, ...(project ? [{ name: project.name, path: project.vault }] : [])];
      for (const scope of scopes) {
        const vault = new Vault(scope.path);
        try {
          const report = await vault.inspect();
          lines.push(`Vault ${scope.name}: ${scope.path}`, `${report.notes.length} valid notes; ${report.problems.length} problems`);
          for (const problem of report.problems) {
            lines.push(`${problem.kind}: ${problem.path} — ${problem.detail}`);
            if (problem.kind === "blank") blanks.push({ vault, path: problem.path });
          }
        } catch {
          lines.push(`Vault ${scope.name}: could not inspect this vault`);
        }
      }
      for (const [role, model] of [
        ["observer", config.observer.model], ["consolidator", config.consolidator.model], ["memory agent", config.memoryAgent.model],
      ] as const) {
        const available = models.some((entry) => entry.kind === "chat" && entry.provider === model.provider && entry.id === model.id);
        lines.push(`${role}: ${model.provider}/${model.id} — ${available ? "available in active catalog" : "unavailable in active catalog"}`);
      }
      lines.push(`Embeddings: ${config.embeddings.provider}/${config.embeddings.model} — ${config.embeddings.provider === "local" ? "local model; not loaded by this check" : "not connected to search runtime"}`);
      lines.push(...await diagnoseDecision(config.decisionModel, models));
    }
    const acknowledged = await this.ask({ title: "Memory doctor", description: lines.join("\n"), options: [{ value: "done", label: "Done" }] });
    if (acknowledged === undefined) return;
    if (inspection.kind !== "valid") return;
    for (const blank of blanks) {
      const current = await blank.vault.blank(blank.path);
      const consent = await this.ask({ title: "Complete blank note?", description: `${blank.vault.root}/${blank.path}`, options: [{ value: "no", label: "Leave unchanged" }, { value: "yes", label: "Complete" }] });
      if (consent !== "yes") continue;
      const type = await this.ask({ title: "Memory type", description: "Choose the type of this manually edited note.", options: noteType.options.map((value) => ({ value, label: value })) });
      if (type === undefined) continue;
      const body = await this.ask({ title: "Memory body", description: "Keep the complete detail in English.", default: current.body });
      if (body === undefined) continue;
      validateContent(body, undefined, inspection.config.limits);
      const date = this.clock.day();
      await blank.vault.completeBlank(current, {
        metadata: { id: this.clock.id(), type: noteType.parse(type), created: date, updated: date },
        body,
      });
      await refreshVault(blank.vault, this.configuration.directory);
    }
  }
}
