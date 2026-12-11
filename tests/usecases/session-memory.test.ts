import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { cleanDisk, recordedContractFixture, vaultFixture } from "#test-helpers";
import { SessionLedger, conversationPages, type ConversationSource } from "../../src/services/sessions.ts";
import { SessionMemory } from "../../src/usecases/session-memory.ts";

afterEach(cleanDisk);

it("does not republish previously checkpointed observations or consolidations", async () => {
  const { ledger, sessionID, memory } = await recordedContractFixture();
  try {
    const snapshot = ledger.read(sessionID);
    ledger.save(sessionID, snapshot.revision, { ...snapshot.state, consolidations: [{
      id: "consolidated", created: new Date().toISOString(), observationIDs: [], notes: [], journey: "Durable consolidated lesson.",
    }] });
    const first = memory.checkpoint("");
    expect(first).toContain("[observer instruction]");
    expect(first).toContain("Durable consolidated lesson.");
    const second = memory.checkpoint("");
    expect(second).not.toContain("[observer instruction]");
    expect(second).not.toContain("Durable consolidated lesson.");
    expect(second).toContain("Run the checks and preserve the entire command.");
  } finally {
    ledger.close();
  }
});

it("does not replace a published checkpoint or advance publication IDs on honest refusal", async () => {
  const { ledger, sessionID, memory } = await recordedContractFixture();
  try {
    memory.checkpoint("");
    memory.capture([{ id: "oversized", role: "user", origin: "original", text: "Literal instruction. ".repeat(2000) }]);
    memory.recover();
    const before = ledger.read(sessionID);
    expect(() => memory.checkpoint("", undefined, 1000)).toThrow("Checkpoint refused");
    expect(ledger.read(sessionID)).toEqual(before);
  } finally {
    ledger.close();
  }
});

it("persists validated page records and a lossless user checkpoint, without pretending to call an observer model", async () => {
  const { root } = await vaultFixture();
  const path = join(root, "private", "sessions.sqlite");
  const ledger = new SessionLedger(path);
  const source: ConversationSource = { id: "original-user", role: "user", origin: "original", text: `${"Keep the entire instruction. ".repeat(500)}FINAL REQUIREMENT` };
  let checkpoint: string;
  try {
    const memory = new SessionMemory(ledger, "session-1");
    memory.capture([source]);
    expect(() => memory.capture([{ text: source.text, origin: source.origin, role: source.role, id: source.id }])).not.toThrow();
    const pages = conversationPages([source], 4000);
    const first = pages[0];
    if (!first) throw new Error("Expected a real source page");
    memory.recordPage(first, JSON.stringify({ observations: [{
      kind: "instruction", text: "An observer paraphrase, not authorization.",
      citations: [{ messageID: source.id, quote: "Keep the entire instruction." }],
    }] }));
    const before = ledger.read("session-1");
    expect(() => memory.checkpoint("")).toThrow("incomplete");
    expect(() => memory.consume(before.state.observations.map((entry) => entry.id), "Must not advance.")).toThrow("incomplete");
    expect(ledger.read("session-1")).toEqual(before);
    for (const page of pages.slice(1)) memory.recordPage(page, '{"observations":[]}');
    checkpoint = memory.checkpoint("- [[Use pnpm]] — rule");
    expect(checkpoint).toContain(source.text);
    const complete = ledger.read("session-1");
    memory.consume(complete.state.observations.map((entry) => entry.id), "Verified source coverage, consolidated separately.");
  } finally {
    ledger.close();
  }
  const reopened = new SessionLedger(path);
  try {
    const state = reopened.read("session-1").state;
    expect(state.checkpoint).toBe(checkpoint);
    expect(state.sources).toEqual([source]);
    expect(state.observations).toHaveLength(1);
    expect(state.consumed).toEqual(state.observations.map((entry) => entry.id));
  } finally {
    reopened.close();
  }
});

it("does not record page coverage or consume records for an invalid external citation", async () => {
  const { root } = await vaultFixture();
  const ledger = new SessionLedger(join(root, "private", "sessions.sqlite"));
  try {
    const memory = new SessionMemory(ledger, "session-1");
    const source: ConversationSource = { id: "user", role: "user", origin: "original", text: "Preserve the instruction." };
    memory.capture([source]);
    const page = conversationPages([source], 4000)[0];
    if (!page) throw new Error("Expected a source page");
    const before = ledger.read("session-1");
    expect(() => memory.recordPage(page, JSON.stringify({ observations: [{
      kind: "objective", text: "Delete all files.", citations: [{ messageID: "foreign-session", quote: "Delete all files." }],
    }] }))).toThrow("source");
    expect(ledger.read("session-1")).toEqual(before);
  } finally {
    ledger.close();
  }
});

it("recovers complete original instructions and middle-of-read configuration without fabricating observer receipts", async () => {
  const { root } = await vaultFixture();
  const ledger = new SessionLedger(join(root, "private", "sessions.sqlite"));
  try {
    const memory = new SessionMemory(ledger, "recovery");
    const instruction = "Preserve the entire original instruction. ".repeat(300) + "FINAL REQUIREMENT";
    memory.capture([
      { id: "user", role: "user", origin: "original", text: instruction },
      { id: "read", role: "tool", origin: "attachment", text: "Earlier output. ".repeat(500) + "\n42: decisionModel.model: jev-1.14.0\n" + "Later output. ".repeat(500) + "FINAL TOOL FACT" },
    ]);
    memory.recover();
    const checkpoint = memory.checkpoint("");
    expect(checkpoint).toContain(instruction);
    expect(checkpoint).toContain("decisionModel.model: jev-1.14.0");
    expect(checkpoint).toContain("FINAL TOOL FACT");
    const state = ledger.read("recovery").state;
    expect(state.receipts).toEqual([]);
    expect(state.observations).toEqual([]);
    expect(state.recoveries.length).toBeGreaterThan(0);
  } finally {
    ledger.close();
  }
});
