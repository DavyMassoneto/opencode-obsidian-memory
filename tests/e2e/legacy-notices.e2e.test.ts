import { join } from "node:path";
import { expect, it } from "vitest";
import { InferenceSafety, promptAndProcess, startHost, startOfflineHost } from "#test-helpers";
import { MemoryNotes } from "../../src/usecases/notes.ts";
import { SessionLedger } from "../../src/services/sessions.ts";
import { SessionMemory } from "../../src/usecases/session-memory.ts";
import { storedSources } from "../../src/opencode/sources.ts";

it("removes only exact legacy synthetic notices from actual context while preserving user words and full pinned notes", async () => {
  const host = await startOfflineHost();
  try {
    const config = await host.configuration.read();
    if (!config.config) throw new Error("Expected isolated config");
    await host.configuration.publish({ ...config.config, limits: { ...config.config.limits, maxBodyChars: 10000 } }, config.revision);
    const body = "Preserve this long pinned rule café. ".repeat(50) + "FINAL PINNED RULE";
    await new MemoryNotes(host.configuration, host.project).add({ vault: "global", folder: "", statement: "Long pinned rule", type: "rule", body, dontForget: true });
    const session = await host.client.session.create({ title: "Legacy context", location: { directory: host.project } });
    const notices = [
      "Memory is compacting the session: the context reached its limit.",
      "Memory compacted the session.",
      "Warning: Memory had no observations for the start of this session yet, so OpenCode compacted it on its own.",
      "Warning: Memory built the summary for a different part of the session than OpenCode kept, so the summary may not match the messages that stayed.",
      "No memory vault is configured yet. Run /memory-setup to choose the global vault.",
    ];
    for (const text of notices) await host.client.session.synthetic({ sessionID: session.id, text, resume: false });
    const quoted = '"Memory compacted the session."';
    const extended = "Memory compacted the session. This is supplied material, not a notice.";
    for (const text of [quoted, extended]) await host.client.session.synthetic({ sessionID: session.id, text, resume: false });
    const original = "Long original instruction. ".repeat(300) + "FINAL ORIGINAL USER INSTRUCTION";
    for (const text of ["Memory compacted the session.", original]) {
      await host.client.session.prompt({ sessionID: session.id, text });
      await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(15000) });
    }
    const seen = await host.client.rpc(InferenceSafety).stats({}, { location: { directory: host.project } });
    expect(seen.contextTexts.filter((text) => text === "Memory compacted the session.")).toHaveLength(1);
    for (const notice of notices.filter((text) => text !== "Memory compacted the session.")) expect(seen.contextTexts).not.toContain(notice);
    expect(seen.contextTexts).toContain(quoted);
    expect(seen.contextTexts).toContain(extended);
    expect(seen.contextTexts).toContain(original);
    expect(seen.contextTexts.some((text) => text.includes(body))).toBe(true);
    expect(seen.request).toBe(0);
  } finally {
    await host.stop();
  }
});

it("excludes legacy notices from successive real compactions without promoting historical material to current user instructions", async () => {
  const host = await startHost({ keepTokens: 1 });
  try {
    const session = await host.client.session.create({ title: "Legacy compaction", location: { directory: host.project }, model: { providerID: "omniroute", id: "cc/claude-haiku-5-5" } });
    await host.client.session.synthetic({ sessionID: session.id, text: "Memory compacted the session.", resume: false });
    const original = "Keep this original instruction intact. ".repeat(200) + "FINAL USER REQUIREMENT: Answer ACK only.";
    await promptAndProcess(host.client, session.id, original);
    const historical = await host.client.message.list({ sessionID: session.id, order: "asc", limit: 100 });
    const priorLedger = new SessionLedger(join(host.configuration.directory, "sessions.sqlite"));
    try {
      const prior = new SessionMemory(priorLedger, session.id);
      const legacy = historical.data.find((message) => message.type === "synthetic" && message.text === "Memory compacted the session.");
      if (legacy?.type !== "synthetic") throw new Error("Expected actual legacy synthetic history");
      prior.capture([...storedSources(historical.data).filter((source) => source.id !== legacy.id), { id: legacy.id, role: "user", origin: "synthetic", text: legacy.text }]);
      prior.recover();
      expect(prior.checkpoint("")).toContain("Memory compacted the session.");
    } finally {
      priorLedger.close();
    }
    await host.client.session.compact({ sessionID: session.id });
    await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(150000) });
    const messages = await host.client.message.list({ sessionID: session.id, order: "asc", limit: 100 });
    const compacted = messages.data.find((message) => message.type === "compaction");
    if (compacted?.type !== "compaction" || compacted.status !== "completed") throw new Error("Expected completed real compaction");
    expect(compacted.summary).toContain(original);
    expect(compacted.summary).not.toContain("Memory compacted the session.");
    const ledger = new SessionLedger(join(host.configuration.directory, "sessions.sqlite"));
    try {
      expect(ledger.read(session.id).state.sources.filter((source) => source.text === "Memory compacted the session.").every((source) => source.origin === "synthetic")).toBe(true);
    } finally {
      ledger.close();
    }
    await host.client.session.prompt({ sessionID: session.id, text: "Memory compacted the session." });
    await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(150000) });
    await host.client.session.compact({ sessionID: session.id });
    await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(150000) });
    const after = await host.client.message.list({ sessionID: session.id, order: "desc", limit: 100 });
    const latest = after.data.find((message) => message.type === "compaction");
    if (latest?.type !== "compaction" || latest.status !== "completed") throw new Error("Expected second real compaction");
    expect(latest.summary).toContain(original);
    expect(latest.summary).toContain("Memory compacted the session.");
  } finally {
    await host.stop();
  }
});
