import { expect, it } from "vitest";
import { consolidationDraft } from "../../src/domain/consolidation.ts";
import { conversationPages, parseObservationDrafts } from "../../src/domain/conversation.ts";
import { importDrafts, importedSource } from "../../src/domain/import.ts";
import { readLayaProbability, readProbability } from "../../src/domain/structured-output.ts";

const limits = { maxBodyChars: 2000, maxStatementChars: 200 };

it("reads the captured fenced observer reply with the same strict rule as consolidation and import", () => {
  const text = "My durable preference is that every deployment must preserve an auditable rollback command.";
  const [page] = conversationPages([{ id: "captured-user", role: "user", origin: "original", text }], 2000);
  const [historical] = conversationPages([importedSource("observations.md", text)], 2000);
  if (!page || !historical) throw new Error("Expected source pages");
  const observation = JSON.stringify({ observations: [{
    kind: "instruction", text: "Preserve an auditable rollback command.",
    citations: [{ messageID: page.messageID, quote: text }],
  }] });
  const consolidation = JSON.stringify({ journey: "", notes: [], discarded: [{ id: "selected", reason: "Transient." }] });
  const imported = '{"notes":[]}';
  for (const wrap of [(value: string) => value, (value: string) => `\`\`\`json\n${value}\n\`\`\``, (value: string) => ` \r\n\`\`\`\r\n${value}\r\n\`\`\`\r\n`]) {
    expect(parseObservationDrafts(wrap(observation), [page])).toHaveLength(1);
    expect(consolidationDraft(wrap(consolidation), ["selected"], limits, false).discarded).toHaveLength(1);
    expect(importDrafts(wrap(imported), historical, limits, false)).toEqual([]);
  }
});

it("reports malformed, incomplete, foreign-language and prose-wrapped output consistently at every text boundary", () => {
  const [page] = conversationPages([importedSource("record.md", "Original evidence.")], 2000);
  if (!page) throw new Error("Expected source page");
  for (const payload of ["```json\n{}", "```json\n{\n```", "Here is JSON:\n{}", "```js\n{}\n```", "```json\n{}\n```\nextra"]) {
    for (const parse of [
      () => parseObservationDrafts(payload, [page]),
      () => consolidationDraft(payload, ["selected"], limits, false),
      () => importDrafts(payload, page, limits, false),
    ]) expect(parse).toThrow(/Invalid structured output/u);
  }
});

it("uses the same JSON framing for Laya while refusing invalid probability types and ranges for both classifiers", () => {
  const payload = '{"answers":{"memory":{"type":"noul","noul":0.5}}}';
  expect(readLayaProbability(payload)).toBe(0.5);
  expect(readLayaProbability(`\`\`\`json\n${payload}\n\`\`\``)).toBe(0.5);
  expect(() => readLayaProbability(`\`\`\`json\n${payload}`)).toThrow("Invalid structured output");
  for (const value of ["0.5", -0.1, 1.1, null, Number.NaN, Number.POSITIVE_INFINITY]) {
    expect(() => readProbability(value)).toThrow();
    expect(() => readLayaProbability(JSON.stringify({ answers: { memory: { type: "noul", noul: value } } }))).toThrow();
  }
});
