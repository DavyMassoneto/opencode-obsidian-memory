import { afterEach, expect, it } from "vitest";
import { cleanDisk, startLaya } from "#test-helpers";
import { DecisionModel } from "../../src/services/decisions.ts";

afterEach(cleanDisk);

it("gets bounded gate and relevance probabilities from the actual Laya multilingual checkpoint", async () => {
  const server = await startLaya();
  try {
    const model = new DecisionModel({
      provider: "laya", endpoint: server.endpoint, model: "multilingual",
      maxTokens: 8192, headMaxTokens: 192, gateThreshold: 0.5, relevanceThreshold: 0.5,
    });
    const gate = await model.gate("Which package manager did we decide to use in this project?");
    const relevance = await model.relevance("Which package manager did we decide to use?", "Use npm to install project packages.");
    expect(gate).toBeGreaterThanOrEqual(0);
    expect(gate).toBeLessThanOrEqual(1);
    expect(relevance).toBeGreaterThanOrEqual(0);
    expect(relevance).toBeLessThanOrEqual(1);
    console.log(`Real Laya probabilities: gate=${gate}; relevance=${relevance}; no cutoff calibration claimed.`);
  } finally {
    await server.stop();
  }
});
