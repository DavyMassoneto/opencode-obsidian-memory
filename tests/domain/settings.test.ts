import { expect, it } from "vitest";
import { setupConfig } from "../../src/domain/config.ts";
import { changeSetting, modelReference } from "../../src/domain/settings.ts";

it("does not reset model versions or cutoffs when the provider is unchanged", () => {
  const config = setupConfig("/vault/global", { provider: "omniroute", id: "cc/claude-haiku-5-5" }, { provider: "omniroute", id: "cc/claude-haiku-5-5" });
  config.decisionModel = { provider: "typesafe", model: "jev-1.14.0", gateThreshold: 0.7, relevanceThreshold: 0.8 };
  expect(changeSetting(config, "decisionModel.provider", "typesafe")).toEqual(config);
  expect(modelReference("omniroute/cc/claude-haiku-5-5")).toEqual(config.observer.model);
  const changed = changeSetting(config, "decisionModel.provider", "laya");
  expect(changed.decisionModel).not.toHaveProperty("gateThreshold");
  expect(changed.decisionModel).not.toHaveProperty("relevanceThreshold");
  expect(config.decisionModel.gateThreshold).toBe(0.7);
});
