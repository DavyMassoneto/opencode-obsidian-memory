import { expect, it } from "vitest";
import { promptAndProcess, startHost } from "#test-helpers";
import { join } from "node:path";
import { SessionLedger } from "../../src/services/sessions.ts";
import { MemoryEvents } from "../../src/opencode/rpc.ts";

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
