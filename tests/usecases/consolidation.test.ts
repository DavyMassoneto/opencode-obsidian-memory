import { mkdir, open, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { cleanDisk, recordedContractFixture } from "#test-helpers";
import { Consolidation } from "../../src/usecases/consolidation.ts";
import { SessionLedger } from "../../src/services/sessions.ts";

afterEach(cleanDisk);

it("keeps a fully published plan pending if newly captured source pages lack observer coverage", async () => {
  const { configuration, root, vault, ledger, memory, sessionID, observationID } = await recordedContractFixture();
  try {
    const operation = new Consolidation(configuration, root, ledger, sessionID);
    const plan = await operation.prepare([observationID], JSON.stringify({
      journey: "Checks.", discarded: [],
      notes: [{ vault: "global", folder: "", statement: "Checks", type: "rule", body: "Run checks.", observationIDs: [observationID] }],
    }));
    memory.capture([{ id: "later-source", role: "user", origin: "original", text: "A later original request whose pages have not been observed." }]);
    await expect(operation.publish()).rejects.toThrow("coverage is incomplete");
    expect(ledger.read(sessionID).state.consumed).toEqual([]);
    expect(ledger.read(sessionID).state.pendingConsolidation?.id).toBe(plan.id);
    expect(await readFile(join(vault.root, "Checks.md"), "utf8")).toContain(plan.notes[0]?.note.metadata.id);
  } finally {
    ledger.close();
  }
});

it("never overwrites a divergent published note or consumes observations during reconciliation", async () => {
  const { configuration, root, vault, ledger, sessionID, observationID } = await recordedContractFixture();
  try {
    const operation = new Consolidation(configuration, root, ledger, sessionID);
    const plan = await operation.prepare([observationID], JSON.stringify({
      journey: "Checks.", discarded: [],
      notes: ["First", "Second"].map((statement) => ({
        vault: "global", folder: "", statement, type: "rule", body: "Run complete checks.", observationIDs: [observationID],
      })),
    }));
    const lockPath = join(vault.root, "Second.md.lock");
    const lock = await open(lockPath, "wx");
    try {
      await expect(operation.publish()).rejects.toThrow();
    } finally {
      await lock.close();
      await unlink(lockPath);
    }
    const path = join(vault.root, "First.md");
    const published = await readFile(path, "utf8");
    const changedBytes = published.replace("Run complete checks.", "A manual change that must survive.");
    await writeFile(path, changedBytes);
    const snapshot = await configuration.read();
    if (!snapshot.config) throw new Error("Expected config");
    await configuration.publish({ ...snapshot.config, context: { budgetChars: snapshot.config.context.budgetChars + 1 } }, snapshot.revision);
    await expect(operation.publish()).rejects.toThrow("changed or collided");
    expect(await readFile(path, "utf8")).toBe(changedBytes);
    expect(ledger.read(sessionID).state.consumed).toEqual([]);
    expect(ledger.read(sessionID).state.pendingConsolidation?.id).toBe(plan.id);
    await expect(readFile(join(vault.root, "Second.md"))).rejects.toThrow();
  } finally {
    ledger.close();
  }
});

it("reconciles a disk-persisted partial plan after an unrelated settings change without duplicating identities", async () => {
  const { configuration, root, vault, ledger, sessionID, observationID } = await recordedContractFixture();
  const operation = new Consolidation(configuration, root, ledger, sessionID);
  const plan = await operation.prepare([observationID], JSON.stringify({
    journey: "The user requested checks.", discarded: [],
    notes: ["First", "Second"].map((statement) => ({
      vault: "global", folder: "", statement, type: "rule", body: "Run checks before deployment.", observationIDs: [observationID],
    })),
  }));
  const lockPath = join(vault.root, "Second.md.lock");
  const lock = await open(lockPath, "wx");
  try {
    await expect(operation.publish()).rejects.toThrow();
  } finally {
    await lock.close();
    await unlink(lockPath);
    ledger.close();
  }
  const snapshot = await configuration.read();
  if (!snapshot.config) throw new Error("Expected config");
  await configuration.publish({ ...snapshot.config, context: { budgetChars: snapshot.config.context.budgetChars + 1 } }, snapshot.revision);
  const reopened = new SessionLedger(join(configuration.directory, "sessions.sqlite"));
  try {
    await new Consolidation(configuration, root, reopened, sessionID).publish();
    const state = reopened.read(sessionID).state;
    expect(state.pendingConsolidation).toBeUndefined();
    expect(state.consumed).toEqual([observationID]);
    expect(state.consolidations[0]?.notes.map((entry) => entry.id)).toEqual(plan.notes.map((entry) => entry.note.metadata.id));
    expect(await readFile(join(vault.root, "First.md"), "utf8")).toContain(plan.notes[0]?.note.metadata.id);
    expect(await readFile(join(vault.root, "Second.md"), "utf8")).toContain(plan.notes[1]?.note.metadata.id);
  } finally {
    reopened.close();
  }
});

it("retains published bytes at the original vault, retargets only unpublished identities, and waits safely for compatible limits", async () => {
  const { configuration, root, vault, ledger, sessionID, observationID } = await recordedContractFixture();
  try {
    const operation = new Consolidation(configuration, root, ledger, sessionID);
    const plan = await operation.prepare([observationID], JSON.stringify({
      journey: "Checks.", discarded: [],
      notes: ["First", "Second"].map((statement) => ({
        vault: "global", folder: "", statement, type: "rule", body: "Run the complete deployment checks.", observationIDs: [observationID],
      })),
    }));
    const lockPath = join(vault.root, "Second.md.lock");
    const lock = await open(lockPath, "wx");
    try {
      await expect(operation.publish()).rejects.toThrow();
    } finally {
      await lock.close();
      await unlink(lockPath);
    }
    const originalBytes = await readFile(join(vault.root, "First.md"));
    const destination = join(root, "new-vault");
    await mkdir(destination);
    const snapshot = await configuration.read();
    if (!snapshot.config) throw new Error("Expected config");
    await configuration.publish({
      ...snapshot.config, global: { vault: destination }, limits: { ...snapshot.config.limits, maxBodyChars: 5 },
    }, snapshot.revision);
    await expect(operation.publish()).rejects.toThrow("limits");
    const blocked = ledger.read(sessionID).state;
    expect(blocked.consumed).toEqual([]);
    expect(blocked.pendingConsolidation?.id).toBe(plan.id);
    expect(blocked.pendingConsolidation?.notes[0]?.publication).toBeDefined();
    expect(blocked.pendingConsolidation?.reconciliation?.problems.length).toBeGreaterThan(0);
    expect(await readFile(join(vault.root, "First.md"))).toEqual(originalBytes);
    const changed = await configuration.read();
    if (!changed.config) throw new Error("Expected config");
    await configuration.publish({ ...changed.config, limits: snapshot.config.limits }, changed.revision);
    await new Consolidation(configuration, root, ledger, sessionID).publish();
    const state = ledger.read(sessionID).state;
    expect(state.pendingConsolidation).toBeUndefined();
    expect(state.consumed).toEqual([observationID]);
    expect(state.consolidations[0]?.notes.map((entry) => entry.id)).toEqual(plan.notes.map((entry) => entry.note.metadata.id));
    expect(state.consolidations[0]?.notes.map((entry) => entry.root)).toEqual([vault.root, destination]);
    expect(await readFile(join(vault.root, "First.md"))).toEqual(originalBytes);
    await expect(readFile(join(destination, "First.md"))).rejects.toThrow();
    expect(await readFile(join(destination, "Second.md"), "utf8")).toContain(plan.notes[1]?.note.metadata.id);
  } finally {
    ledger.close();
  }
});

it("resumes real interrupted publications with their planned identities and consumes observations only afterwards", async () => {
  const { configuration, root, vault, ledger, sessionID, observationID } = await recordedContractFixture();
  const consolidation = new Consolidation(configuration, root, ledger, sessionID);
  const payload = JSON.stringify({
    journey: "The user requested checks.",
    notes: [
      { vault: "global", folder: "", statement: "Run checks", type: "rule", body: "Run the checks.", observationIDs: [observationID] },
      { vault: "global", folder: "", statement: "Preserve commands", type: "rule", body: "Preserve the entire command.", observationIDs: [observationID] },
    ], discarded: [],
  });
  const plan = await consolidation.prepare([observationID], payload);
  const lockPath = join(vault.root, "Preserve commands.md.lock");
  const lock = await open(lockPath, "wx");
  try {
    await expect(consolidation.publish()).rejects.toThrow();
    expect(ledger.read(sessionID).state.consumed).toEqual([]);
    expect(await readFile(join(vault.root, "Run checks.md"), "utf8")).toContain(plan.notes[0]?.note.metadata.id);
  } finally {
    await lock.close();
    await unlink(lockPath);
    ledger.close();
  }
  const reopened = new SessionLedger(join(configuration.directory, "sessions.sqlite"));
  try {
    await new Consolidation(configuration, root, reopened, sessionID).publish();
    const completed = reopened.read(sessionID).state;
    expect(completed.pendingConsolidation).toBeUndefined();
    expect(completed.consumed).toEqual([observationID]);
    expect(completed.consolidations[0]?.notes).toHaveLength(2);
    expect(completed.journey).toBe("The user requested checks.");
    expect(await readFile(join(vault.root, "Preserve commands.md"), "utf8")).toContain(plan.notes[1]?.note.metadata.id);
  } finally {
    reopened.close();
  }
});

it("does not consume missing support or record a plan that omits selected observations", async () => {
  const { configuration, root, ledger, sessionID, observationID } = await recordedContractFixture();
  try {
    const consolidation = new Consolidation(configuration, root, ledger, sessionID);
    const before = ledger.read(sessionID);
    await expect(consolidation.prepare([observationID], JSON.stringify({ journey: "", notes: [], discarded: [] }))).rejects.toThrow("account");
    await expect(consolidation.prepare([observationID], JSON.stringify({
      journey: "", notes: [{ vault: "global", folder: "", statement: "Unsupported", type: "fact", body: "Not supported.", observationIDs: ["foreign"] }], discarded: [],
    }))).rejects.toThrow("support");
    expect(ledger.read(sessionID)).toEqual(before);
  } finally {
    ledger.close();
  }
});
