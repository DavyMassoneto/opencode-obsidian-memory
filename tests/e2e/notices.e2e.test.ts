import { expect, it } from "vitest";
import { InferenceSafety, startOfflineHost } from "#test-helpers";
import { MemoryEvents } from "../../src/opencode/rpc.ts";

it("keeps an unclaimed notice out of the conversation without waking a model or contaminating a later model context", async () => {
  const host = await startOfflineHost();
  try {
    const session = await host.client.session.create({ title: "Actual notice fallback", location: { directory: host.project } });
    const before = await host.client.rpc(InferenceSafety).stats({}, { location: { directory: host.project } });
    await host.client.session.command({ sessionID: session.id, name: "memory-import", text: "" });
    await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(15000) });
    const notices = await host.client.message.list({ sessionID: session.id });
    const inbox = await host.client.session.inbox.list({ sessionID: session.id });
    expect(inbox).toEqual([]);
    expect(notices.data).toEqual([]);
    const status = await host.client.rpc(MemoryEvents).status({ sessionID: session.id }, { location: { directory: host.project } });
    expect(status.message).toBe("Imported 0 memory notes.");
    expect(notices.data.some((message) => message.type === "assistant")).toBe(false);
    await host.client.session.prompt({ sessionID: session.id, text: "A self-contained question: what is two plus two?" });
    await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(15000) });
    const after = await host.client.rpc(InferenceSafety).stats({}, { location: { directory: host.project } });
    expect(after.request).toBe(before.request);
    expect(after.context).toBeGreaterThan(before.context);
    expect(after.noticeMessages).toBe(0);
    const delivered = await host.client.message.list({ sessionID: session.id });
    expect(delivered.data.filter((message) => message.type === "synthetic")).toEqual([]);
  } finally {
    await host.stop();
  }
});

it("excludes legacy notices stored by older versions from the real context without deleting user history", async () => {
  const host = await startOfflineHost();
  try {
    const session = await host.client.session.create({ title: "Legacy notice context", location: { directory: host.project } });
    for (let index = 0; index < 5; index += 1) await host.client.session.synthetic({
      sessionID: session.id, text: "Memory compacted the session.", metadata: { obsidianMemoryNotice: true }, resume: false,
    });
    await host.client.session.prompt({ sessionID: session.id, text: "Keep this real user instruction, not the legacy status." });
    await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(15000) });
    const safety = await host.client.rpc(InferenceSafety).stats({}, { location: { directory: host.project } });
    expect(safety.context).toBeGreaterThan(0);
    expect(safety.request).toBe(0);
    expect(safety.noticeMessages).toBe(0);
    const messages = await host.client.message.list({ sessionID: session.id });
    expect(messages.data.filter((message) => message.type === "synthetic")).toHaveLength(5);
    expect(messages.data.some((message) => message.type === "user" && message.text === "Keep this real user instruction, not the legacy status.")).toBe(true);
  } finally {
    await host.stop();
  }
});
