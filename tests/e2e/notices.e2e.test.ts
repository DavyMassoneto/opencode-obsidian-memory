import { expect, it } from "vitest";
import { InferenceSafety, startOfflineHost } from "#test-helpers";

it("stores an unclaimed notice for clients without a plugin part without waking a model or forwarding it into a later model context", async () => {
  const host = await startOfflineHost();
  try {
    const session = await host.client.session.create({ title: "Actual notice fallback", location: { directory: host.project } });
    const before = await host.client.rpc(InferenceSafety).stats({}, { location: { directory: host.project } });
    await host.client.session.command({ sessionID: session.id, name: "memory-import", text: "" });
    await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(15000) });
    const notices = await host.client.message.list({ sessionID: session.id });
    const inbox = await host.client.session.inbox.list({ sessionID: session.id });
    expect(inbox).toHaveLength(1);
    const notice = inbox[0];
    expect(notice?.type).toBe("synthetic");
    if (notice?.type !== "synthetic") throw new Error("Expected the native non-resuming notice");
    expect(notice.payload.text).toBe("Imported 0 memory notes.");
    expect(notices.data.some((message) => message.type === "assistant")).toBe(false);
    await host.client.session.prompt({ sessionID: session.id, text: "A self-contained question: what is two plus two?" });
    await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(15000) });
    const after = await host.client.rpc(InferenceSafety).stats({}, { location: { directory: host.project } });
    expect(after.request).toBe(before.request);
    expect(after.context).toBeGreaterThan(before.context);
    expect(after.noticeMessages).toBe(0);
    const delivered = await host.client.message.list({ sessionID: session.id });
    expect(delivered.data.some((message) => message.type === "synthetic" && message.text === "Imported 0 memory notes.")).toBe(true);
  } finally {
    await host.stop();
  }
});
