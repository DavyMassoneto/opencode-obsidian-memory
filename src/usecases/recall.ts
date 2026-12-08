import { join } from "node:path";
import { Configuration } from "../services/config.ts";
import { DecisionModel, recallCutoffs, selectRecall, projectRecall, type PredicateTransport, type RecallCandidate } from "../services/decisions.ts";
import { SessionLedger } from "../services/sessions.ts";
import { MemoryContext } from "./context.ts";
import { SemanticSearch } from "./semantic.ts";
export type { PredicateTransport } from "../services/decisions.ts";

export class MemoryRecall {
  constructor(readonly configuration: Configuration, readonly directory: string, readonly sessionID: string) {}

  async project(messageID: string, visibleMessageIDs: readonly string[]) {
    const snapshot = await this.configuration.read();
    if (!snapshot.config) return { text: "", history: [] };
    const ledger = new SessionLedger(join(this.configuration.directory, "sessions.sqlite"));
    try {
      return projectRecall(ledger.read(this.sessionID).state.recalls, messageID, visibleMessageIDs, snapshot.config.context.budgetChars);
    } finally {
      ledger.close();
    }
  }

  async run(messageID: string, message: string, jev?: PredicateTransport, signal?: AbortSignal): Promise<{ text: string; notice?: string }> {
    const snapshot = await this.configuration.read();
    if (!snapshot.config) return { text: "" };
    const ledger = new SessionLedger(join(this.configuration.directory, "sessions.sqlite"));
    try {
      const previous = ledger.read(this.sessionID).state;
      const config = snapshot.config;
      if (previous.recalls.some((entry) => entry.messageID === messageID)) {
        return { text: projectRecall(previous.recalls, messageID, [], config.context.budgetChars).text };
      }
      const cutoffs = recallCutoffs(config.decisionModel);
      let selected = { text: "", ids: [] as string[] };
      let notice: string | undefined;
      if (!cutoffs) {
        notice = `Per-message memory is off: configure ${[
          ...(config.decisionModel.gateThreshold === undefined ? ["gateThreshold"] : []),
          ...(config.decisionModel.relevanceThreshold === undefined ? ["relevanceThreshold"] : []),
        ].join(" and ")} for Laya.`;
      } else {
        try {
          const model = new DecisionModel(config.decisionModel, jev, signal);
          const gate = await model.gate(message);
          if (gate > cutoffs.gate) {
            const hits = await new SemanticSearch(this.configuration, this.directory).search(message, "both");
            const catalog = await new MemoryContext(this.configuration, this.directory).catalog();
            const candidates: RecallCandidate[] = [];
            let unscorable = 0;
            for (const hit of hits) {
              const entry = catalog.notes.find((note) => note.vault === hit.vault && note.path === hit.path);
              if (!entry || entry.note.body !== hit.body) throw new Error("Memory note changed during recall");
              const id = `${entry.vault}:${entry.note.metadata.id}`;
              if (previous.loaded.includes(id) || entry.note.metadata.dontForget) continue;
              try {
                candidates.push({
                  id, vault: entry.vault, path: entry.path, body: entry.note.body, dontForget: false,
                  probability: await model.relevance(message, `${entry.path}\n${entry.note.body}`),
                });
              } catch {
                unscorable += 1;
              }
            }
            const currentNotes = (await new MemoryContext(this.configuration, this.directory).catalog()).notes;
            if (candidates.some((candidate) => !currentNotes.some((entry) =>
              `${entry.vault}:${entry.note.metadata.id}` === candidate.id && entry.path === candidate.path &&
              entry.note.body === candidate.body && !entry.note.metadata.dontForget))) {
              throw new Error("Memory note changed while scoring recall");
            }
            selected = selectRecall(gate, cutoffs, candidates, ledger.read(this.sessionID).state.loaded, config.context.budgetChars);
            if (unscorable) notice = `${unscorable} memory notes could not be scored and were not loaded.`;
          }
        } catch (error) {
          if (process.env.MEMORY_TEST_FAILURE_DIAGNOSTICS === "1") {
            let problem = error instanceof Error ? error.message : "Unknown recall failure";
            for (const key of [process.env.OMNIROUTE_API_KEY, process.env.TYPESAFE_API_KEY]) {
              if (key) problem = problem.replaceAll(key, "[REDACTED]");
            }
            console.error("Memory recall failure", problem);
          }
          notice = "Memory recall is unavailable; no alternate decision or embeddings model was used.";
        }
      }
      if ((await this.configuration.read()).revision !== snapshot.revision) return { text: "", notice: "Memory settings changed during recall; no new notes were loaded." };
      const current = ledger.read(this.sessionID);
      if (current.state.recalls.some((entry) => entry.messageID === messageID)) {
        return { text: projectRecall(current.state.recalls, messageID, [], config.context.budgetChars).text };
      }
      const repeatedNotice = current.state.recalls.some((entry) => entry.notice === notice);
      ledger.save(this.sessionID, current.revision, {
        ...current.state,
        loaded: [...new Set([...current.state.loaded, ...selected.ids])],
        recalls: [...current.state.recalls, { messageID, text: selected.text, ...(notice ? { notice } : {}) }],
      });
      return { text: selected.text, ...(notice && !repeatedNotice ? { notice } : {}) };
    } finally {
      ledger.close();
    }
  }
}
