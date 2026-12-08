import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { cleanDisk, memoryFixture } from "#test-helpers";
import { MemoryContext } from "../../src/usecases/context.ts";
import { SessionLedger } from "../../src/services/sessions.ts";
import { Tokens } from "../../src/services/tokens.ts";

afterEach(cleanDisk);

it("loads full dontForget bodies outside the recall budget and retains the initial session snapshot", async () => {
  const { configuration, memory, root } = await memoryFixture();
  const pinned = await memory.add({ vault: "global", folder: "Rules", statement: "Keep every detail", type: "rule", body: "Never omit this instruction. ".repeat(20), dontForget: true });
  const ledger = new SessionLedger(join(configuration.directory, "sessions.sqlite"));
  try {
    const context = new MemoryContext(configuration, root);
    const initial = await context.initial(ledger, "session");
    expect(initial).toContain(pinned.note.body);
    expect(initial).toContain("Don't forget");
    expect(ledger.read("session").state.loaded).toContain(`global:${pinned.note.metadata.id}`);
    await memory.update("global", pinned.path, { body: "A later manually requested update." });
    expect(await context.initial(ledger, "session")).toBe(initial);
    expect(await context.initial(ledger, "next-session")).toContain("A later manually requested update.");
  } finally {
    ledger.close();
  }
});

it("limits the map with a real tokenizer without cutting a note path in half", async () => {
  const { configuration, root } = await memoryFixture();
  const snapshot = await configuration.read();
  if (!snapshot.config) throw new Error("Expected configured memory");
  await configuration.publish({ ...snapshot.config, compaction: { mapTokens: 10 } }, snapshot.revision);
  const map = await new MemoryContext(configuration, root).map();
  expect(new Tokens().count(map)).toBeLessThanOrEqual(10);
  expect(map.includes("Use npm") && !map.includes("Use npm.md")).toBe(false);
});

it("reports the actual omitted-note count after making room for the omission notice", async () => {
  const { configuration, memory, root } = await memoryFixture();
  await memory.add({ vault: "global", folder: "", statement: "Extra one", type: "fact", body: "First extra note." });
  await memory.add({ vault: "global", folder: "", statement: "Extra two", type: "fact", body: "Second extra note." });
  for (const budget of [24, 32, 40]) {
    const snapshot = await configuration.read();
    if (!snapshot.config) throw new Error("Expected configured memory");
    await configuration.publish({ ...snapshot.config, compaction: { mapTokens: budget } }, snapshot.revision);
    const map = await new MemoryContext(configuration, root).map();
    const count = /\[(\d+) notes omitted/u.exec(map)?.[1];
    if (count) expect(Number(count)).toBe(3 - map.split("\n").filter((line) => line.startsWith("- ")).length);
  }
});
