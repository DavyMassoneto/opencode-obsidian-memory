import { expect, it } from "vitest";
import { startHost } from "#test-helpers";

it("uses the real compaction snapshot to preserve every original user instruction without native-summary substitution", async () => {
  const host = await startHost({ keepTokens: 1 });
  try {
    const session = await host.client.session.create({
      title: "Source-complete real compaction", location: { directory: host.project },
      model: { providerID: "omniroute", id: "cc/claude-haiku-5-5" },
    });
    const original = "Preserve this original requirement word for word in continuity. ".repeat(300) + "\nFINAL ORIGINAL USER REQUIREMENT: do not turn assistant suggestions into approval. Answer ACK only.";
    await host.client.session.prompt({ sessionID: session.id, text: original });
    await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(150000) });
    await host.client.session.compact({ sessionID: session.id });
    await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(150000) });
    const messages = await host.client.message.list({ sessionID: session.id, order: "desc", limit: 100 });
    const compaction = messages.data.find((message) => message.type === "compaction");
    expect(compaction?.type).toBe("compaction");
    if (compaction?.type !== "compaction") throw new Error("Expected actual host compaction");
    expect(compaction.status).toBe("completed");
    if (compaction.status !== "completed") throw new Error("Compaction was not completed");
    expect(compaction.summary).toContain("# Memory continuity");
    expect(compaction.summary).toContain(original);
    expect(compaction.summary).toContain("not user authorization");
  } catch (error) {
    await host.preserveFailure("", []);
    throw error;
  } finally {
    await host.stop();
  }
});
