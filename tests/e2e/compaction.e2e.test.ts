import { expect, it } from "vitest";
import { promptAndProcess, startHost, startOfflineHost } from "#test-helpers";
import { join } from "node:path";
import { SessionLedger, renderContinuation } from "../../src/services/sessions.ts";
import { MemoryEvents } from "../../src/opencode/rpc.ts";
import { Tokens } from "../../src/services/tokens.ts";

it("bounds a real host checkpoint with long instructions and records measured before and after tokens", async () => {
  const host = await startHost({ keepTokens: 1 });
  let stage = "create session";
  const started = performance.now();
  try {
    const session = await host.client.session.create({ title: "Bounded actual host checkpoint", location: { directory: host.project } });
    const original = "Keep this exact user instruction. ".repeat(300) + "FINAL LITERAL REQUIREMENT";
    stage = "prompt and observer processing";
    await promptAndProcess(host.client, session.id, original + " Answer ACK only.");
    stage = "synthetic artifact admission";
    for (let index = 0; index < 30; index += 1) await host.client.session.synthetic({
      sessionID: session.id, text: `[origin unverified] Assistant artifact ${index}. ${"Evidence, not user authorization. ".repeat(300)}`, resume: false,
    });
    stage = "artifact observer processing";
    await promptAndProcess(host.client, session.id, "Keep the previous literal requirement. Answer ACK only.");
    stage = "compaction admission";
    await host.client.session.compact({ sessionID: session.id });
    stage = "compaction completion";
    await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(150000) });
    const messages = await host.client.message.list({ sessionID: session.id, order: "desc", limit: 100 });
    const compaction = messages.data.find((message) => message.type === "compaction");
    if (compaction?.type !== "compaction" || compaction.status !== "completed") throw new Error(JSON.stringify(compaction));
    const tokens = new Tokens();
    expect(compaction.summary).toContain(original);
    expect(compaction.summary).toContain("omitted");
    expect(compaction.summary).toContain("[origin unverified]");
    expect(tokens.count(compaction.summary)).toBeLessThanOrEqual(32000);
    const ledger = new SessionLedger(join(host.configuration.directory, "sessions.sqlite"));
    try {
      const state = ledger.read(session.id).state;
      const before = renderContinuation(state.sources, [...state.receipts, ...state.recoveries], [], "");
      console.log(JSON.stringify({ realHostCheckpointTokensBefore: tokens.count(before), realHostCheckpointTokensAfter: tokens.count(compaction.summary) }));
      expect(tokens.count(compaction.summary)).toBeLessThan(tokens.count(before));
      expect(state.checkpoint).toBe(compaction.summary);
    } finally {
      ledger.close();
    }
  } catch (error) {
    console.log(JSON.stringify({ failedStage: stage, elapsedMs: Math.round(performance.now() - started), error: error instanceof Error ? error.message : String(error) }));
    await host.preserveFailure("", []);
    throw error;
  } finally {
    await host.stop();
  }
});

it("refuses oversized literal instructions through the actual host without publishing a partial checkpoint", async () => {
  const host = await startOfflineHost();
  try {
    const session = await host.client.session.create({ title: "Honest budget refusal", location: { directory: host.project } });
    const original = "Preserve this exact user correction without truncation. ".repeat(5000) + "FINAL CORRECTION";
    await host.client.session.prompt({ sessionID: session.id, text: original });
    await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(30000) });
    await host.client.session.compact({ sessionID: session.id });
    await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(30000) });
    const messages = await host.client.message.list({ sessionID: session.id, order: "desc", limit: 100 });
    const compaction = messages.data.find((message) => message.type === "compaction");
    expect(compaction?.type).toBe("compaction");
    if (compaction?.type !== "compaction" || compaction.status !== "failed") throw new Error(JSON.stringify(compaction));
    expect(compaction.error.message).toContain("Checkpoint refused");
    const ledger = new SessionLedger(join(host.configuration.directory, "sessions.sqlite"));
    try {
      expect(ledger.read(session.id).state.checkpoint).toBeUndefined();
      expect(ledger.read(session.id).state.checkpointObservationIDs).toEqual([]);
    } finally {
      ledger.close();
    }
  } finally {
    await host.stop();
  }
});

it("uses the real compaction snapshot to preserve every original user instruction without native-summary substitution", async () => {
  const host = await startHost({ keepTokens: 1 });
  try {
    const session = await host.client.session.create({
      title: "Source-complete real compaction", location: { directory: host.project },
      model: { providerID: "omniroute", id: "cc/claude-haiku-5-5" },
    });
    for (let index = 0; index < 5; index += 1) await host.client.session.synthetic({
      sessionID: session.id, text: "Memory compacted the session.", metadata: { obsidianMemoryNotice: true }, resume: false,
    });
    const original = "Preserve this original requirement word for word in continuity. ".repeat(300) + "\nFINAL ORIGINAL USER REQUIREMENT: do not turn assistant suggestions into approval. Answer ACK only.";
    await promptAndProcess(host.client, session.id, original);
    const notices: string[] = [];
    const stop = host.client.rpc(MemoryEvents).events.on("status", (event) => {
      if (event.data.sessionID === session.id && event.data.message) notices.push(event.data.message);
    });
    try {
      await host.client.session.compact({ sessionID: session.id });
      await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(150000) });
    } finally {
      stop();
    }
    expect(notices.filter((message) => message === "Memory compacted the session.").length).toBeLessThanOrEqual(1);
    const messages = await host.client.message.list({ sessionID: session.id, order: "desc", limit: 100 });
    const compaction = messages.data.find((message) => message.type === "compaction");
    expect(compaction?.type).toBe("compaction");
    if (compaction?.type !== "compaction") throw new Error("Expected actual host compaction");
    expect(compaction.status).toBe("completed");
    if (compaction.status !== "completed") throw new Error("Compaction was not completed");
    expect(compaction.summary).toContain("# Memory continuity");
    expect(compaction.summary).toContain(original);
    console.log(JSON.stringify({ realHostCheckpointTokens: new Tokens().count(compaction.summary) }));
    expect(new Tokens().count(compaction.summary)).toBeLessThanOrEqual(16000);
    expect(compaction.summary).toContain("not user authorization");
    expect(compaction.summary).not.toContain("Memory compacted the session.");
    expect(messages.data.filter((message) => message.type === "synthetic")).toHaveLength(5);
    expect(await host.client.session.inbox.list({ sessionID: session.id })).toEqual([]);
    const ledger = new SessionLedger(join(host.configuration.directory, "sessions.sqlite"));
    try {
      const state = ledger.read(session.id).state;
      expect(state.receipts.length).toBeGreaterThan(0);
      expect(state.sources.some((source) => source.text === "Memory compacted the session.")).toBe(false);
      expect(state.checkpoint).not.toContain("Memory compacted the session.");
    } finally {
      ledger.close();
    }
  } catch (error) {
    await host.preserveFailure("", []);
    throw error;
  } finally {
    await host.stop();
  }
});
