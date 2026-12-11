import { join } from "node:path";
import { expect, it } from "vitest";
import { promptAndProcess, startHost } from "#test-helpers";
import { SessionLedger } from "../../src/services/sessions.ts";
import { Vault } from "../../src/services/vault.ts";

it("observes real completed conversation pages, consolidates them into verified vault files, and removes its actual helper sessions", async () => {
  const host = await startHost();
  const responses: string[] = [];
  let sessionID = "";
  try {
    const snapshot = await host.configuration.read();
    if (!snapshot.config) throw new Error("Expected memory configuration");
    await host.configuration.publish({
      ...snapshot.config,
      observer: { ...snapshot.config.observer, chunkTokens: 512, concurrency: 2 },
      consolidator: { ...snapshot.config.consolidator, atPoolTokens: 1, poolTargetTokens: 1 },
    }, snapshot.revision);
    const session = await host.client.session.create({
      title: "Actual observer and consolidator acceptance", location: { directory: host.project },
      model: { providerID: "omniroute", id: "cc/claude-haiku-5-5" },
    });
    sessionID = session.id;
    const original = "My durable preference is that every deployment must preserve an auditable rollback command. Record that preference through your background memory processing, not through tools in this answer. Answer ACK only; do not call any tool.";
    const phases = await promptAndProcess(host.client, session.id, original, responses);
    expect(phases).toContain("consolidating");
    const ledger = new SessionLedger(join(host.configuration.directory, "sessions.sqlite"));
    try {
      const state = ledger.read(session.id).state;
      expect(state.sources.some((source) => source.role === "user" && source.origin === "original" && source.text === original)).toBe(true);
      expect(state.receipts.length).toBeGreaterThan(0);
      expect(state.observations.length).toBeGreaterThan(0);
      expect(state.consolidations.length).toBeGreaterThan(0);
      expect(state.consumed.length).toBeGreaterThan(0);
      expect(state.pendingConsolidation).toBeUndefined();
      const notes = await new Vault(host.vault).list();
      expect(notes.some((entry) => /rollback/iu.test(entry.note.body))).toBe(true);
      for (const consolidation of state.consolidations) for (const note of consolidation.notes) {
        expect((await new Vault(host.vault).get(note.path)).note.metadata.id).toBe(note.id);
      }
    } finally {
      ledger.close();
    }
    const sessions = await host.client.session.list();
    expect(sessions.data.some((entry) => entry.title?.startsWith("obsidian-memory:"))).toBe(false);
  } catch (error) {
    await host.preserveFailure(sessionID, responses);
    throw error;
  } finally {
    await host.stop();
  }
});
