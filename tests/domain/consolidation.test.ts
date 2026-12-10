import { expect, it } from "vitest";
import { consolidationDraft } from "../../src/domain/consolidation.ts";

const limits = { maxBodyChars: 2000, maxStatementChars: 200 };
const draft = {
  journey: "User requires an auditable rollback command.",
  notes: [{
    vault: "global", folder: "preferences", statement: "Deployment rollback",
    type: "rule", body: "Every deployment must preserve an auditable rollback command.",
    observationIDs: ["observation-1"], dontForget: false,
  }],
  discarded: [],
};

it("accepts a complete JSON code fence without changing the validated consolidation", () => {
  const payload = JSON.stringify(draft);
  for (const fence of ["```json\n", "```\r\n"]) {
    expect(consolidationDraft(` \n${fence}${payload}\n\`\`\`\n`, ["observation-1"], limits, false))
      .toEqual(consolidationDraft(payload, ["observation-1"], limits, false));
  }
});

it("refuses the measured string-valued dontForget instead of interpreting it as approval to pin", () => {
  expect(() => consolidationDraft(JSON.stringify({
    ...draft, notes: [{ ...draft.notes[0], dontForget: "Deployments need an auditable rollback command." }],
  }), ["observation-1"], limits, false)).toThrow();
});

it("does not extract JSON from prose, accept trailing content, or relax observation attribution", () => {
  const payload = JSON.stringify(draft);
  for (const text of [`Here is JSON:\n${payload}`, `\`\`\`json\n${payload}\n\`\`\`\nextra`, `\`\`\`json\n${payload}`]) {
    expect(() => consolidationDraft(text, ["observation-1"], limits, false)).toThrow();
  }
  expect(() => consolidationDraft(`\`\`\`json\n${payload}\n\`\`\``, ["another-observation"], limits, false)).toThrow("outside");
});

it("identifies the unsafe statement and portable filename rule for model correction", () => {
  expect(() => consolidationDraft(JSON.stringify({
    ...draft, notes: [{ ...draft.notes[0], statement: "Deployment rollback." }],
  }), ["observation-1"], limits, false)).toThrow(/statement.*Deployment rollback\..*trailing dot/u);
});
