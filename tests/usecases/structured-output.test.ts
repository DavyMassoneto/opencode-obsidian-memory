import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { cleanDisk, recordedContractFixture } from "#test-helpers";
import { conversationPages, SessionLedger } from "../../src/services/sessions.ts";
import { Consolidation } from "../../src/usecases/consolidation.ts";

afterEach(cleanDisk);

it("persists neither observer receipts nor publications when both supplied observer responses are invalid", async () => {
  const { configuration, ledger, memory, sessionID, vault } = await recordedContractFixture();
  const source = { id: "new-user", role: "user" as const, origin: "original" as const, text: "Preserve rollback evidence." };
  memory.capture([source]);
  const [page] = conversationPages([source], 2000);
  if (!page) throw new Error("Expected source page");
  const before = ledger.read(sessionID);
  const files = await readdir(vault.root, { recursive: true });
  const notes = await vault.list();
  try {
    for (const payload of ["```json\n{\n```", '{"observations":[}']) {
      expect(() => memory.recordPage(page, payload)).toThrow(/Invalid structured output/u);
      expect(ledger.read(sessionID)).toEqual(before);
    }
    for (const text of ["First invalid attribution.", "Second invalid attribution."]) {
      expect(() => memory.recordPage(page, JSON.stringify({ observations: [{
        kind: "instruction", text, citations: [{ messageID: source.id, quote: "Unstated approval." }],
      }] }))).toThrow("quote");
      expect(ledger.read(sessionID)).toEqual(before);
    }
  } finally {
    ledger.close();
  }
  const reopened = new SessionLedger(join(configuration.directory, "sessions.sqlite"));
  try {
    expect(reopened.read(sessionID)).toEqual(before);
    expect(reopened.read(sessionID).state.consumed).toEqual([]);
    expect(await readdir(vault.root, { recursive: true })).toEqual(files);
    expect(await vault.list()).toEqual(notes);
  } finally {
    reopened.close();
  }
});

it("persists no plan, publication or consumption when both supplied consolidation responses are invalid", async () => {
  const { configuration, root, ledger, sessionID, vault, observationID } = await recordedContractFixture();
  const before = ledger.read(sessionID);
  const files = await readdir(vault.root, { recursive: true });
  const notes = await vault.list();
  try {
    const operation = new Consolidation(configuration, root, ledger, sessionID);
    for (const payload of ["```json\n{\n```", '{"notes":[}']) {
      await expect(operation.prepare([observationID], payload)).rejects.toThrow(/Invalid structured output/u);
      await operation.publish();
      expect(ledger.read(sessionID)).toEqual(before);
    }
    for (const dontForget of ["First invalid boolean.", "Second invalid boolean."]) {
      await expect(operation.prepare([observationID], JSON.stringify({
        journey: "", discarded: [], notes: [{
          vault: "global", folder: "", statement: "Must not publish", type: "rule",
          body: "Run the checks.", observationIDs: [observationID], dontForget,
        }],
      }))).rejects.toThrow();
      await operation.publish();
      expect(ledger.read(sessionID)).toEqual(before);
    }
  } finally {
    ledger.close();
  }
  const reopened = new SessionLedger(join(configuration.directory, "sessions.sqlite"));
  try {
    expect(reopened.read(sessionID)).toEqual(before);
    expect(reopened.read(sessionID).state.pendingConsolidation).toBeUndefined();
    expect(reopened.read(sessionID).state.consumed).toEqual([]);
    expect(await readdir(vault.root, { recursive: true })).toEqual(files);
    expect(await vault.list()).toEqual(notes);
  } finally {
    reopened.close();
  }
});
