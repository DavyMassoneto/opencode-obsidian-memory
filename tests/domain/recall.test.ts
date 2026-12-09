import { expect, it } from "vitest";
import { recallCutoffs, selectRecall } from "../../src/domain/recall.ts";

it("keeps Jev cutoffs distinct from Laya's explicitly required cutoffs", () => {
  expect(recallCutoffs({ provider: "typesafe", model: "jev-1.14.0" })).toEqual({ gate: 0.5, relevance: 0.5 });
  expect(recallCutoffs({ provider: "laya", endpoint: "http://127.0.0.1:8000/v1/systemone", model: "multilingual", maxTokens: 8192, headMaxTokens: 192 })).toBeUndefined();
});

it("uses strict gate and inclusive relevance, skips loaded and pinned notes, and counts complete rendered notes against the character budget", () => {
  const candidates = [
    { id: "global:a", path: "a.md", vault: "global" as const, body: "First", probability: 0.9, dontForget: false },
    { id: "global:b", path: "b.md", vault: "global" as const, body: "Second", probability: 0.5, dontForget: false },
    { id: "global:c", path: "c.md", vault: "global" as const, body: "Pinned", probability: 1, dontForget: true },
  ];
  expect(selectRecall(0.5, { gate: 0.5, relevance: 0.5 }, candidates, [], 1000)).toEqual({ text: "", ids: [] });
  const selected = selectRecall(0.51, { gate: 0.5, relevance: 0.5 }, candidates, ["global:a"], 1000);
  expect(selected.ids).toEqual(["global:b"]);
  expect(selected.text).toContain("Second");
  expect(selectRecall(1, { gate: 0.5, relevance: 0.5 }, candidates, ["global:a"], selected.text.length - 1).ids).toEqual([]);
});
