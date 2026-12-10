import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { cleanDisk, memoryFixture } from "#test-helpers";
import { SessionLedger } from "../../src/services/sessions.ts";
import { SessionPipeline } from "../../src/usecases/pipeline.ts";
import { Configuration } from "../../src/services/config.ts";

afterEach(cleanDisk);

it("persists one setup notice for an unconfigured session without reading any vault", async () => {
  const { root } = await memoryFixture();
  const configuration = new Configuration(join(root, "unconfigured"), "linux");
  expect(await new SessionPipeline(configuration, root, "no-setup").setupNotice()).toContain("/memory-setup");
  expect(await new SessionPipeline(configuration, root, "no-setup").setupNotice()).toBeUndefined();
  const ledger = new SessionLedger(join(configuration.directory, "sessions.sqlite"));
  try {
    expect(ledger.read("no-setup").state.setupNoticeShown).toBe(true);
    expect(ledger.read("no-setup").state.sources).toEqual([]);
  } finally {
    ledger.close();
  }
});

it("writes a source-complete compaction checkpoint on real disk without a model or an observer substitute", async () => {
  const { configuration, root } = await memoryFixture();
  const text = "Keep this original instruction in full. ".repeat(500) + "FINAL ORIGINAL REQUIREMENT";
  const pipeline = new SessionPipeline(configuration, root, "compaction");
  const checkpoint = await pipeline.compact([
    { id: "original-user", role: "user", origin: "original", text },
    { id: "synthetic", role: "user", origin: "synthetic", text: "A generated suggestion is not authorization." },
  ]);
  expect(checkpoint).toContain(text);
  expect(checkpoint).toContain("[synthetic user synthetic]");
  const ledger = new SessionLedger(join(configuration.directory, "sessions.sqlite"));
  try {
    const state = ledger.read("compaction").state;
    expect(state.checkpoint).toBe(checkpoint);
    expect(state.receipts).toEqual([]);
    expect(state.observations).toEqual([]);
    expect(state.recoveries.length).toBeGreaterThan(0);
  } finally {
    ledger.close();
  }
});
