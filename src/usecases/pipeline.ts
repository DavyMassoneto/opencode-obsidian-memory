import { join } from "node:path";
import { Configuration, containingProject } from "../services/config.ts";
import { SessionLedger, observationInstructions, parseObservationDrafts, consolidationInstructions, consolidationDraft, type ConversationSource } from "../services/sessions.ts";
import { Tokens } from "../services/tokens.ts";
import { validatedResponse, type WorkerFactory } from "../services/worker.ts";
import { MemoryContext } from "./context.ts";
import { SessionMemory } from "./session-memory.ts";
import { Consolidation } from "./consolidation.ts";

export type { ConversationSource } from "../services/sessions.ts";

export class SessionPipeline {
  constructor(readonly configuration: Configuration, readonly directory: string, readonly sessionID: string) {}

  async enabled(): Promise<boolean> {
    return (await this.configuration.read()).config !== undefined;
  }

  async setupNotice(): Promise<string | undefined> {
    if (await this.enabled()) return undefined;
    const ledger = new SessionLedger(join(this.configuration.directory, "sessions.sqlite"));
    try {
      const snapshot = ledger.read(this.sessionID);
      if (snapshot.state.setupNoticeShown) return undefined;
      ledger.save(this.sessionID, snapshot.revision, { ...snapshot.state, setupNoticeShown: true });
      return "Memory is not configured. Run /memory-setup to choose your vault and models.";
    } finally {
      ledger.close();
    }
  }

  async initial(): Promise<string> {
    if (!(await this.configuration.read()).config) return "";
    const ledger = new SessionLedger(join(this.configuration.directory, "sessions.sqlite"));
    try {
      return await new MemoryContext(this.configuration, this.directory).initial(ledger, this.sessionID);
    } finally {
      ledger.close();
    }
  }

  async compact(sources: readonly ConversationSource[], inputWindow?: number): Promise<string | undefined> {
    if (!(await this.configuration.read()).config) return undefined;
    const ledger = new SessionLedger(join(this.configuration.directory, "sessions.sqlite"));
    try {
      const memory = new SessionMemory(ledger, this.sessionID);
      memory.capture(sources);
      memory.recover();
      return memory.checkpoint(await new MemoryContext(this.configuration, this.directory).map(), sources.map((source) => source.id), inputWindow);
    } finally {
      ledger.close();
    }
  }

  async observe(sources: readonly ConversationSource[], factory: WorkerFactory, phase: (phase: "observing" | "consolidating" | "idle") => Promise<void>): Promise<void> {
    const snapshot = await this.configuration.read();
    const config = snapshot.config;
    if (!config) return;
    const ledger = new SessionLedger(join(this.configuration.directory, "sessions.sqlite"));
    try {
      const memory = new SessionMemory(ledger, this.sessionID);
      memory.capture(sources);
      const state = ledger.read(this.sessionID).state;
      const tokens = new Tokens();
      const pages = tokens.uncovered(state.sources, state.receipts, config.observer.chunkTokens);
      if (pages.length) {
        await phase("observing");
        const results = await Promise.allSettled(Array.from({ length: Math.min(config.observer.concurrency, pages.length) }, async () => {
          const worker = await factory({ task: "observe", model: config.observer.model, thinking: config.observer.thinking });
          try {
            for (let page = pages.shift(); page; page = pages.shift()) {
              const payload = await validatedResponse(worker, observationInstructions, JSON.stringify({
                source: { id: page.messageID, role: page.source.role, origin: page.source.origin, hash: page.sourceHash },
                from: page.from, to: page.to, text: page.text,
              }), (response) => { parseObservationDrafts(response, [page]); });
              memory.recordPage(page, payload);
            }
          } finally {
            await worker.close();
          }
        }));
        const failed = results.find((result) => result.status === "rejected");
        if (failed?.status === "rejected") {
          const failure: unknown = failed.reason;
          throw failure instanceof Error ? failure : new Error("Memory observer failed");
        }
      }
      const consolidation = new Consolidation(this.configuration, this.directory, ledger, this.sessionID);
      if (ledger.read(this.sessionID).state.pendingConsolidation) {
        await phase("consolidating");
        await consolidation.publish();
      }
      const current = ledger.read(this.sessionID).state;
      const active = current.observations.filter((entry) => !current.consumed.includes(entry.id));
      const sourceOrder = new Map(current.sources.map((source, index) => [source.id, index]));
      const order = (citations: readonly { messageID: string }[]) => citations.reduce((first, citation) =>
        Math.min(first, sourceOrder.get(citation.messageID) ?? Number.MAX_SAFE_INTEGER), Number.MAX_SAFE_INTEGER);
      active.sort((left, right) => order(left.draft.citations) - order(right.draft.citations) || left.created.localeCompare(right.created));
      if (tokens.count(JSON.stringify(active)) > config.consolidator.atPoolTokens && active.length) {
        const selected: typeof active = [];
        while (active.length && (!selected.length || tokens.count(JSON.stringify(active)) > config.consolidator.poolTargetTokens)) {
          const entry = active.shift();
          if (entry) selected.push(entry);
        }
        await phase("consolidating");
        const worker = await factory({ task: "consolidate", model: config.consolidator.model, thinking: config.consolidator.thinking });
        let payload: string;
        try {
          payload = await validatedResponse(worker, consolidationInstructions, JSON.stringify({
            observations: selected, journey: current.journey, limits: config.limits,
            journeyTokens: config.consolidator.journeyTokens,
            projectRegistered: containingProject(config, this.directory, this.configuration.platform) !== undefined,
            memoryMap: await new MemoryContext(this.configuration, this.directory).map(),
          }), (response) => {
            const draft = consolidationDraft(response, selected.map((entry) => entry.id), config.limits,
              containingProject(config, this.directory, this.configuration.platform) !== undefined);
            if (tokens.count(draft.journey) > config.consolidator.journeyTokens) throw new Error("Consolidation journey exceeds its token budget");
          });
        } finally {
          await worker.close();
        }
        if ((await this.configuration.read()).revision !== snapshot.revision) throw new Error("Configuration changed while consolidating");
        await consolidation.prepare(selected.map((entry) => entry.id), payload);
        await consolidation.publish();
      }
      await phase("idle");
    } finally {
      ledger.close();
    }
  }
}
