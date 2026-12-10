import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { cleanDisk, memoryFixture, startLaya } from "#test-helpers";
import { MemoryRecall } from "../../src/usecases/recall.ts";
import { SessionLedger } from "../../src/services/sessions.ts";
import { MemoryContext } from "../../src/usecases/context.ts";

afterEach(cleanDisk);

it("recalls real vault notes through actual Laya and E5 and retains loaded identities across new instances", async () => {
  const server = await startLaya();
  try {
    const { configuration, memory, original, root } = await memoryFixture();
    const pinned = await memory.add({ vault: "global", folder: "", statement: "Pinned policy", type: "rule", body: "Always preserve this complete instruction.", dontForget: true });
    const snapshot = await configuration.read();
    if (!snapshot.config) throw new Error("Expected config");
    await configuration.publish({
      ...snapshot.config,
      decisionModel: {
        provider: "laya", endpoint: server.endpoint, model: "multilingual", maxTokens: 8192, headMaxTokens: 192,
        gateThreshold: 0, relevanceThreshold: 0,
      },
    }, snapshot.revision);
    const ledger = new SessionLedger(join(configuration.directory, "sessions.sqlite"));
    try {
      await new MemoryContext(configuration, root).initial(ledger, "real-recall");
      const result = await new MemoryRecall(configuration, root, "real-recall").run("user-one", "Which package manager did we decide to use?");
      expect(result.notice).toBeUndefined();
      expect(result.text).toContain(original.note.body);
      expect(result.text).not.toContain(pinned.note.body);
      expect(result.text.length).toBeLessThanOrEqual(snapshot.config.context.budgetChars);
      const loaded = ledger.read("real-recall").state.loaded;
      expect(loaded.sort()).toEqual([`global:${original.note.metadata.id}`, `global:${pinned.note.metadata.id}`].sort());
      const repeated = await new MemoryRecall(configuration, root, "real-recall").run("user-one", "Which package manager did we decide to use?");
      expect(repeated.text).toBe(result.text);
      expect(ledger.read("real-recall").state.recalls).toHaveLength(1);
      const next = await new MemoryRecall(configuration, root, "real-recall").run("user-two", "Remind me of our dependency manager.");
      expect(next.text).toBe("");
      expect((await new MemoryRecall(configuration, root, "real-recall").project("user-two", ["user-one", "user-two"])).history)
        .toEqual([{ messageID: "user-one", text: result.text }]);
      expect(ledger.read("real-recall").state.loaded.sort()).toEqual(loaded);
      console.log(`Real recall: ${loaded.length} loaded identities; cached context=${result.text.length} characters; repeated notes=0; explicit test cutoffs only.`);
    } finally {
      ledger.close();
    }
  } finally {
    await server.stop();
  }
});
