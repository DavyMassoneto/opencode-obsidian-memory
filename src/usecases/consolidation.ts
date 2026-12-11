import { Clock } from "../services/clock.ts";
import { Configuration, containingProject } from "../services/config.ts";
import { SessionLedger, consolidationDraft, uncoveredPages } from "../services/sessions.ts";
import { Tokens } from "../services/tokens.ts";
import { Vault, notePath, revision, writeNote, validateContent } from "../services/vault.ts";
import { refreshVault } from "./vault-assets.ts";

export class Consolidation {
  constructor(readonly configuration: Configuration, readonly directory: string, readonly ledger: SessionLedger, readonly sessionID: string, readonly clock = new Clock()) {}

  async prepare(ids: readonly string[], payload: string) {
    const config = await this.configuration.read();
    if (!config.config || !config.revision) throw new Error("Run /memory-setup first");
    const snapshot = this.ledger.read(this.sessionID);
    if (snapshot.state.pendingConsolidation) throw new Error("A consolidation publication is already pending");
    if (uncoveredPages(snapshot.state.sources, snapshot.state.receipts, 4000).length) throw new Error("Consolidation source coverage is incomplete");
    if (ids.some((id) => !snapshot.state.observations.some((entry) => entry.id === id) || snapshot.state.consumed.includes(id))) {
      throw new Error("Consolidation observation is missing or already consumed");
    }
    const project = containingProject(config.config, this.directory, this.configuration.platform);
    const draft = consolidationDraft(payload, ids, config.config.limits, project !== undefined);
    if (new Tokens().count(draft.journey) > config.config.consolidator.journeyTokens) throw new Error("Consolidation journey exceeds its token budget");
    const date = this.clock.day();
    const notes = draft.notes.map((note) => ({
      vault: note.vault, root: note.vault === "global" ? config.config.global.vault : project?.vault ?? "",
      path: notePath(note.folder, note.statement),
      note: {
        metadata: { id: this.clock.id(), created: date, updated: date, type: note.type, ...(note.dontForget ? { dontForget: true as const } : {}) },
        body: note.body,
      },
    }));
    for (const note of notes) await new Vault(note.root).assertVacant(note.path);
    const plan = {
      id: this.clock.id(), created: this.clock.instant(), configurationRevision: config.revision,
      observationIDs: [...ids], notes, journey: draft.journey,
    };
    this.ledger.save(this.sessionID, snapshot.revision, { ...snapshot.state, pendingConsolidation: plan });
    return plan;
  }

  async publish(): Promise<void> {
    const initial = this.ledger.read(this.sessionID);
    const original = initial.state.pendingConsolidation;
    if (!original) return;
    const tokens = new Tokens();
    const reconcile = async () => {
      const config = await this.configuration.read();
      if (!config.config || !config.revision) throw new Error("Memory configuration is unavailable during consolidation");
      const before = this.ledger.read(this.sessionID).state.pendingConsolidation;
      if (!before || before.id !== original.id) throw new Error("Consolidation plan changed");
      const project = containingProject(config.config, this.directory, this.configuration.platform);
      const problems: string[] = [];
      const notes = [];
      for (const entry of before.notes) {
        const hash = revision(writeNote(entry.note));
        const existing = await new Vault(entry.root).maybeGet(entry.path);
        if (existing && existing.revision !== hash) throw new Error("Consolidation note changed or collided on disk");
        if (entry.publication && (!existing || entry.publication.revision !== hash)) throw new Error("Consolidation recorded publication is missing or divergent");
        if (existing) {
          notes.push({ ...entry, publication: { revision: hash } });
          continue;
        }
        const root = entry.vault === "global" ? config.config.global.vault : project?.vault;
        if (!root) {
          problems.push(`Destination is unavailable for ${entry.vault}:${entry.path}`);
          notes.push(entry);
          continue;
        }
        const destination = await new Vault(root).maybeGet(entry.path);
        if (destination && destination.revision !== hash) throw new Error("Consolidation destination changed or collided on disk");
        if (destination) {
          notes.push({ ...entry, root, publication: { revision: hash } });
          continue;
        }
        try {
          validateContent(entry.note.body, entry.path.slice(entry.path.lastIndexOf("/") + 1).replace(/\.md$/u, ""), config.config.limits);
        } catch {
          problems.push(`Current note limits do not admit ${entry.vault}:${entry.path}`);
        }
        notes.push({ ...entry, root });
      }
      if (tokens.count(before.journey) > config.config.consolidator.journeyTokens) problems.push("Current journey limits do not admit the planned journey");
      if ((await this.configuration.read()).revision !== config.revision) throw new Error("Configuration changed while reconciling consolidation; retry publication");
      const current = this.ledger.read(this.sessionID);
      if (JSON.stringify(current.state.pendingConsolidation) !== JSON.stringify(before)) throw new Error("Consolidation plan changed");
      const plan = {
        ...before, notes,
        configurationRevision: problems.length ? before.configurationRevision : config.revision,
        reconciliation: { configurationRevision: config.revision, problems },
      };
      this.ledger.save(this.sessionID, current.revision, { ...current.state, pendingConsolidation: plan });
      if (problems.length) throw new Error(`Consolidation reconciliation blocked: ${problems.join("; ")}`);
      return plan;
    };
    const verify = async (entry: typeof original.notes[number]) => {
      const existing = await new Vault(entry.root).maybeGet(entry.path);
      if (existing && existing.revision !== revision(writeNote(entry.note))) throw new Error("Consolidation note changed or collided on disk");
      return existing;
    };
    let plan = await reconcile();
    for (let index = 0; index < plan.notes.length; index += 1) {
      plan = await reconcile();
      const entry = plan.notes[index];
      if (!entry) throw new Error("Consolidation plan lost a note");
      if (!entry.publication) await new Vault(entry.root).create(entry.path, entry.note);
      plan = await reconcile();
      await refreshVault(new Vault(entry.root), this.configuration.directory);
    }
    for (const entry of plan.notes) if (!await verify(entry)) throw new Error("Consolidation publication is missing");
    plan = await reconcile();
    const current = this.ledger.read(this.sessionID);
    if (current.state.pendingConsolidation?.id !== plan.id) throw new Error("Consolidation plan changed");
    if (uncoveredPages(current.state.sources, current.state.receipts, 4000).length) throw new Error("Consolidation source coverage is incomplete");
    if (plan.observationIDs.some((id) => current.state.consumed.includes(id))) throw new Error("Consolidation observations were already consumed");
    this.ledger.save(this.sessionID, current.revision, {
      ...current.state, pendingConsolidation: undefined,
      consumed: [...current.state.consumed, ...plan.observationIDs], journey: plan.journey,
      consolidations: [...current.state.consolidations, {
        id: plan.id, created: plan.created, observationIDs: plan.observationIDs, journey: plan.journey,
        notes: plan.notes.map((entry) => ({ vault: entry.vault, root: entry.root, path: entry.path, id: entry.note.metadata.id })),
      }],
    });
  }
}
