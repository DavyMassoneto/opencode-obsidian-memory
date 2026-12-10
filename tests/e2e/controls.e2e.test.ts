import { expect, it } from "vitest";
import { InferenceSafety, startOfflineHost } from "#test-helpers";

it("rejects generation through the actual no-inference policy and refuses an empty compaction without a substitute", async () => {
  const host = await startOfflineHost();
  try {
    const session = await host.client.session.create({ title: "Inference-denied controls", location: { directory: host.project } });
    const beforeSafety = await host.client.rpc(InferenceSafety).stats({}, { location: { directory: host.project } });
    await expect(host.client.session.generate({ sessionID: session.id, prompt: "This request must be rejected before inference." },
      { signal: AbortSignal.timeout(10000) })).rejects.toThrow("UnexpectedStatus: 500");
    const afterSafety = await host.client.rpc(InferenceSafety).stats({}, { location: { directory: host.project } });
    expect(afterSafety.generation).toBe(beforeSafety.generation + 1);
    expect(afterSafety.request).toBe(beforeSafety.request);
    const before = await host.client.message.list({ sessionID: session.id });
    expect(before.data.filter((message) => message.type === "assistant")).toEqual([]);
    await host.client.session.compact({ sessionID: session.id });
    await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(15000) });
    const after = await host.client.message.list({ sessionID: session.id });
    const compaction = after.data.find((message) => message.type === "compaction");
    expect(compaction?.type).toBe("compaction");
    if (compaction?.type !== "compaction") throw new Error("Expected actual host compaction");
    expect(compaction.status).toBe("failed");
    if (compaction.status !== "failed") throw new Error("Expected the native no-boundary refusal");
    expect(compaction.error.type).toBe("compaction.unavailable");
    expect(compaction.error.message).toBe("Nothing to compact yet");
    expect(after.data.filter((message) => message.type === "assistant")).toEqual([]);
  } finally {
    await host.stop();
  }
});
