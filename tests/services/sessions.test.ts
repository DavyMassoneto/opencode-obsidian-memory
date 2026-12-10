import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { cleanDisk, vaultFixture } from "#test-helpers";
import { SessionLedger } from "../../src/services/sessions.ts";

afterEach(cleanDisk);

it("rejects a stale writer and retains the committed session across a real database reopen", async () => {
  const { root } = await vaultFixture();
  const path = join(root, "private", "sessions.sqlite");
  const ledger = new SessionLedger(path);
  try {
    const first = ledger.read("session-1");
    const stale = ledger.read("session-1");
    ledger.save("session-1", first.revision, { ...first.state, journey: "Committed journey." });
    expect(() => ledger.save("session-1", stale.revision, { ...stale.state, journey: "Lost update." })).toThrow("changed");
  } finally {
    ledger.close();
  }
  const reopened = new SessionLedger(path);
  try {
    expect(reopened.read("session-1").state.journey).toBe("Committed journey.");
    expect(reopened.read("another-session").state.journey).toBe("");
  } finally {
    reopened.close();
  }
});
