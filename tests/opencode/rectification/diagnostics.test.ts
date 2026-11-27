import { expect, test } from "vitest"

import { jsonDiagnostic, looksLikeParseFailure } from "#src/opencode"

test("a diagnostic keeps the length and the first and last 300 characters of the reply", () => {
  const text = `${"a".repeat(400)}${"b".repeat(400)}`
  const diagnostic = jsonDiagnostic("attribution", "completed", text)
  expect(diagnostic).toEqual({
    source: "attribution",
    status: "completed",
    length: 800,
    head: "a".repeat(300),
    tail: "b".repeat(300),
  })
})

test("a short reply gives the whole text as both ends", () => {
  const diagnostic = jsonDiagnostic("attribution", "empty", "not json")
  expect(diagnostic.length).toBe(8)
  expect(diagnostic.head).toBe("not json")
  expect(diagnostic.tail).toBe("not json")
})

test("only a problem that names JSON counts as a parse failure", () => {
  expect(looksLikeParseFailure(["Invalid attribution JSON"])).toBe(true)
  expect(looksLikeParseFailure(["unexpected end of JSON input"])).toBe(true)
  expect(looksLikeParseFailure(["The model did not answer"])).toBe(false)
})
