import { expect, it } from "vitest";
import { Tokens } from "../../src/services/tokens.ts";

it("pages complete Unicode sources within the real tokenizer budget without dropping any characters", () => {
  const tokens = new Tokens();
  const source = { id: "message", role: "user" as const, origin: "original" as const, text: "Ação e 🚀 com 日本語. ".repeat(100) };
  const pages = tokens.pages([source], 30);
  expect(pages.length).toBeGreaterThan(1);
  expect(pages.map((page) => page.text).join("")).toBe(source.text);
  expect(pages.every((page) => tokens.count(page.text) <= 30)).toBe(true);
  for (const page of pages) expect(source.text.slice(page.from, page.to)).toBe(page.text);
});
