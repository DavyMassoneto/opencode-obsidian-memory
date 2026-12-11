import { join } from "node:path";
import { rm } from "node:fs/promises";
import { expect, it } from "vitest";
import { InferenceSafety, startOfflineHost } from "#test-helpers";
import { MemoryNotes } from "../../src/usecases/notes.ts";
import { SessionLedger } from "../../src/services/sessions.ts";
import { MemoryEvents } from "../../src/opencode/rpc.ts";
import { selectRecall } from "../../src/services/decisions.ts";

it("projects prior recall beside its actual historical prompt without replaying it into the current system budget", async () => {
  const host = await startOfflineHost();
  try {
    const snapshot = await host.configuration.read();
    if (!snapshot.config) throw new Error("Expected config");
    await host.configuration.publish({
      ...snapshot.config, context: { budgetChars: 120 },
      decisionModel: { provider: "laya", endpoint: "http://127.0.0.1:8000/v1/systemone", model: "multilingual", maxTokens: 8192, headMaxTokens: 192 },
    }, snapshot.revision);
    const saved = await new MemoryNotes(host.configuration, host.project).add({
      vault: "global", folder: "", statement: "Historical rule", type: "rule", body: "Keep the original deployment command.",
    });
    const selected = selectRecall(1, { gate: 0.5, relevance: 0.5 }, [{
      id: `global:${saved.note.metadata.id}`, path: saved.path, vault: "global", body: saved.note.body, probability: 1, dontForget: false,
    }], [], 120);
    const session = await host.client.session.create({ title: "Actual per-prompt recall projection", location: { directory: host.project } });
    await host.client.session.prompt({ sessionID: session.id, text: "Original instruction before historical memory." });
    await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(15000) });
    const messages = await host.client.message.list({ sessionID: session.id });
    const original = messages.data.find((message) => message.type === "user");
    if (original?.type !== "user") throw new Error("Expected an actual stored user prompt");
    const ledger = new SessionLedger(join(host.configuration.directory, "sessions.sqlite"));
    try {
      const state = ledger.read(session.id);
      ledger.save(session.id, state.revision, {
        ...state.state, loaded: selected.ids,
        recalls: [{ messageID: original.id, text: selected.text }],
      });
      await host.client.session.prompt({ sessionID: session.id, text: "A new self-contained prompt with recall disabled." });
      await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(15000) });
      const seen = await host.client.rpc(InferenceSafety).stats({}, { location: { directory: host.project } });
      expect(seen.context).toBeGreaterThanOrEqual(2);
      expect(seen.request).toBe(0);
      expect(seen.currentRecallChars).toBe(0);
      expect(seen.historicalRecalls).toHaveLength(1);
      expect(seen.historicalRecalls[0]).toContain(saved.note.body);
      expect(ledger.read(session.id).state.recalls[0]?.text).toBe(selected.text);
      const after = await host.client.message.list({ sessionID: session.id });
      expect(after.data.find((message) => message.id === original.id)).toEqual(original);
    } finally {
      ledger.close();
    }
  } finally {
    await host.stop();
  }
});

it("persists a single setup notice through actual unconfigured context hooks without loading a vault", async () => {
  const host = await startOfflineHost();
  try {
    await rm(host.configuration.path);
    const session = await host.client.session.create({ title: "Unconfigured context", location: { directory: host.project } });
    await host.client.session.prompt({ sessionID: session.id, text: "First actual unconfigured request." });
    await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(15000) });
    const status = await host.client.rpc(MemoryEvents).status({ sessionID: session.id }, { location: { directory: host.project } });
    expect(status.message).toContain("/memory-setup");
    const ledger = new SessionLedger(join(host.configuration.directory, "sessions.sqlite"));
    try {
      const first = ledger.read(session.id);
      expect(first.state.setupNoticeShown).toBe(true);
      expect(first.state.loaded).toEqual([]);
      await host.client.session.prompt({ sessionID: session.id, text: "Second actual unconfigured request." });
      await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(15000) });
      expect(ledger.read(session.id)).toEqual(first);
      expect(await host.client.session.inbox.list({ sessionID: session.id })).toEqual([]);
      const messages = await host.client.message.list({ sessionID: session.id });
      expect(messages.data.filter((message) => message.type === "synthetic")).toEqual([]);
      const safety = await host.client.rpc(InferenceSafety).stats({}, { location: { directory: host.project } });
      expect(safety.request).toBe(0);
      expect(safety.noticeMessages).toBe(0);
    } finally {
      ledger.close();
    }
  } finally {
    await host.stop();
  }
});

it("runs the real context hook with full pinned memory and a persisted missing-cutoff notice before denying inference", async () => {
  const host = await startOfflineHost();
  try {
    const snapshot = await host.configuration.read();
    if (!snapshot.config) throw new Error("Expected config");
    await host.configuration.publish({
      ...snapshot.config,
      decisionModel: { provider: "laya", endpoint: "http://127.0.0.1:8000/v1/systemone", model: "multilingual", maxTokens: 8192, headMaxTokens: 192 },
    }, snapshot.revision);
    const pinned = await new MemoryNotes(host.configuration, host.project).add({
      vault: "global", folder: "", statement: "Preserve exact source", type: "rule", body: "Preserve UTF-8 café and CRLF content without making suggestions into approval.", dontForget: true,
    });
    const session = await host.client.session.create({ title: "Actual context denial", location: { directory: host.project } });
    const before = await host.client.rpc(InferenceSafety).stats({}, { location: { directory: host.project } });
    await host.client.session.prompt({ sessionID: session.id, text: "Which rules did I ask you to remember?" });
    await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(15000) });
    const after = await host.client.rpc(InferenceSafety).stats({}, { location: { directory: host.project } });
    const messages = await host.client.message.list({ sessionID: session.id });
    const errors = messages.data.flatMap((message) => (message.type === "assistant" || message.type === "idle") && message.error ? [message.error.message] : []);
    expect(after.context, JSON.stringify({ errors, messages: messages.data.map((message) => message.type), safety: after })).toBeGreaterThan(before.context);
    expect(after.request).toBe(before.request);
    expect(after.noticeMessages).toBe(0);
    expect(await host.client.session.inbox.list({ sessionID: session.id })).toEqual([]);
    expect(messages.data.filter((message) => message.type === "synthetic")).toEqual([]);
    const ledger = new SessionLedger(join(host.configuration.directory, "sessions.sqlite"));
    try {
      const state = ledger.read(session.id).state;
      expect(state.initialContext).toContain(pinned.note.body);
      expect(state.recalls).toHaveLength(1);
      expect(state.recalls[0]?.notice).toContain("gateThreshold and relevanceThreshold");
      expect(state.observations).toEqual([]);
    } finally {
      ledger.close();
    }
    for (const message of messages.data) if (message.type === "assistant") expect(message.content).toEqual([]);
  } finally {
    await host.stop();
  }
});
