import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { cleanDisk, InferenceSafety, startLaya, startOfflineHost } from "#test-helpers";
import { LocalEmbeddings } from "../../src/services/embeddings.ts";
import { MemoryNotes } from "../../src/usecases/notes.ts";
import { SessionLedger } from "../../src/services/sessions.ts";

afterEach(cleanDisk);

it("recalls a real note in OpenCode's actual context hook using real local classifiers and embeddings while denying conversation inference", async () => {
  const server = await startLaya();
  let host: Awaited<ReturnType<typeof startOfflineHost>> | undefined;
  try {
    host = await startOfflineHost();
    const snapshot = await host.configuration.read();
    if (!snapshot.config) throw new Error("Expected config");
    await host.configuration.publish({
      ...snapshot.config,
      decisionModel: {
        provider: "laya", endpoint: server.endpoint, model: "multilingual", maxTokens: 8192, headMaxTokens: 192,
        gateThreshold: 0, relevanceThreshold: 0,
      },
    }, snapshot.revision);
    const saved = await new MemoryNotes(host.configuration, host.project).add({
      vault: "global", folder: "", statement: "Dependency manager", type: "rule", body: "Use npm for this project's dependencies.",
    });
    const embeddings = new LocalEmbeddings(join(host.configuration.directory, "models"));
    try {
      await embeddings.embed("Preload the exact configured model into the isolated host cache.", "query");
    } finally {
      await embeddings.close();
    }
    const session = await host.client.session.create({ title: "Real local recall before denial", location: { directory: host.project } });
    const before = await host.client.rpc(InferenceSafety).stats({}, { location: { directory: host.project } });
    await host.client.session.prompt({ sessionID: session.id, text: "Which package manager did we decide to use?" });
    await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(60000) });
    const after = await host.client.rpc(InferenceSafety).stats({}, { location: { directory: host.project } });
    expect(after.context).toBeGreaterThan(before.context);
    expect(after.request).toBe(before.request);
    const ledger = new SessionLedger(join(host.configuration.directory, "sessions.sqlite"));
    try {
      const state = ledger.read(session.id).state;
      expect(state.recalls[0]?.notice).toBeUndefined();
      expect(state.recalls[0]?.text).toContain(saved.note.body);
      expect(state.loaded).toEqual([`global:${saved.note.metadata.id}`]);
      expect(state.observations).toEqual([]);
    } finally {
      ledger.close();
    }
    console.log("PASS: actual OpenCode context hook loaded the real E5/Laya-selected note; conversation model requests=0.");
  } finally {
    try {
      await host?.stop();
    } finally {
      await server.stop();
    }
  }
});
