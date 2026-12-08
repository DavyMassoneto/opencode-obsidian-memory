import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { cleanDisk, memoryFixture } from "#test-helpers";
import { MemoryRecall } from "../../src/usecases/recall.ts";
import { SessionLedger } from "../../src/services/sessions.ts";
import { MemoryContext } from "../../src/usecases/context.ts";
import { selectRecall } from "../../src/services/decisions.ts";
import { SessionPipeline } from "../../src/usecases/pipeline.ts";

afterEach(cleanDisk);

it("publishes only the cached current prompt within its budget and preserves earlier complete recall records", async () => {
  const { configuration, memory, root, original } = await memoryFixture();
  const second = await memory.add({ vault: "global", folder: "", statement: "Run checks", type: "rule", body: "Run checks before deployment." });
  const pinned = await memory.add({ vault: "global", folder: "", statement: "Pinned", type: "rule", body: "Never omit this pinned instruction. ".repeat(10), dontForget: true });
  const selections = [original, second].map((entry) => selectRecall(1, { gate: 0.5, relevance: 0.5 }, [{
    id: `global:${entry.note.metadata.id}`, vault: "global", path: entry.path, body: entry.note.body, dontForget: false, probability: 1,
  }], [], 1000));
  const budget = Math.max(...selections.map((entry) => entry.text.length));
  const snapshot = await configuration.read();
  if (!snapshot.config) throw new Error("Expected config");
  await configuration.publish({
    ...snapshot.config, context: { budgetChars: budget },
    decisionModel: { provider: "laya", endpoint: "http://127.0.0.1:8000/v1/systemone", model: "multilingual", maxTokens: 8192, headMaxTokens: 192 },
  }, snapshot.revision);
  const ledger = new SessionLedger(join(configuration.directory, "sessions.sqlite"));
  try {
    expect(await new MemoryContext(configuration, root).initial(ledger, "projection")).toContain(pinned.note.body);
    const initial = ledger.read("projection");
    ledger.save("projection", initial.revision, {
      ...initial.state,
      loaded: [...initial.state.loaded, ...selections.flatMap((entry) => entry.ids)],
      recalls: selections.map((entry, index) => ({ messageID: `prompt-${index}`, text: entry.text })),
    });
    const recall = new MemoryRecall(configuration, root, "projection");
    expect((await recall.run("prompt-1", "Cached prompt")).text).toBe(selections[1]?.text);
    expect((await recall.run("prompt-1", "Cached prompt")).text.length).toBeLessThanOrEqual(budget);
    expect((await recall.run("gate-off", "No configured Laya cutoffs")).text).toBe("");
    expect(await recall.project("prompt-1", ["prompt-0", "prompt-1"])).toEqual({
      text: selections[1]?.text, history: [{ messageID: "prompt-0", text: selections[0]?.text }],
    });
    expect((await recall.project("gate-off", [])).history).toEqual([]);
    const checkpoint = await new SessionPipeline(configuration, root, "projection").compact([
      { id: "prompt-0", role: "user", origin: "original", text: "First actual instruction." },
      { id: "prompt-1", role: "user", origin: "original", text: "Second actual instruction." },
    ]);
    for (const selection of selections) expect(checkpoint).toContain(selection.text);
    const reduced = await configuration.read();
    if (!reduced.config) throw new Error("Expected config");
    await configuration.publish({ ...reduced.config, context: { budgetChars: 1 } }, reduced.revision);
    expect((await recall.run("prompt-1", "Cached prompt")).text).toBe("");
    expect(ledger.read("projection").state.recalls.slice(0, 2).map((entry) => entry.text)).toEqual(selections.map((entry) => entry.text));
  } finally {
    ledger.close();
  }
});

it("keeps Laya memory off without both cutoffs and persists one honest notice without touching a model", async () => {
  const { configuration, root } = await memoryFixture();
  const snapshot = await configuration.read();
  if (!snapshot.config) throw new Error("Expected config");
  await configuration.publish({
    ...snapshot.config,
    decisionModel: { provider: "laya", endpoint: "http://127.0.0.1:8000/v1/systemone", model: "multilingual", maxTokens: 8192, headMaxTokens: 192 },
  }, snapshot.revision);
  const recall = new MemoryRecall(configuration, root, "session");
  const result = await recall.run("original-user-message", "What did we decide before?");
  expect(result.text).toBe("");
  expect(result.notice).toContain("gateThreshold");
  expect(result.notice).toContain("relevanceThreshold");
  expect((await recall.run("original-user-message", "What did we decide before?")).notice).toBeUndefined();
  const ledger = new SessionLedger(join(configuration.directory, "sessions.sqlite"));
  try {
    expect(ledger.read("session").state.loaded).toEqual([]);
    expect(ledger.read("session").state.recalls).toHaveLength(1);
  } finally {
    ledger.close();
  }
});
