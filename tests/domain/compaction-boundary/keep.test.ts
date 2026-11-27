import { expect, it } from "vitest"

import type { WindowEntry } from "#src/domain"
import { keptMessageId, windowTokens } from "#src/domain"

const TEXT = "a".repeat(40)

function entry(id: string, isUser: boolean, text: string): WindowEntry {
  return { id, isUser, text }
}

it("counts a window entry's tokens the way OpenCode does, rounding a quarter of its characters", () => {
  expect(windowTokens("")).toBe(0)
  expect(windowTokens("abc")).toBe(1)
  expect(windowTokens("abcde")).toBe(1)
  expect(windowTokens("abcdef")).toBe(2)
  expect(windowTokens(TEXT)).toBe(10)
})

it("keeps the newest user message verbatim when the whole conversation fits beside the summary", () => {
  const entries = [entry("u1", true, TEXT), entry("a1", false, TEXT), entry("u2", true, TEXT), entry("a2", false, TEXT)]
  expect(keptMessageId(entries, 100, false)).toBe("u2")
})

it("starts the kept part at the oldest entry that fits in the keep budget", () => {
  const entries = [entry("u1", true, TEXT), entry("a1", false, TEXT), entry("u2", true, TEXT), entry("a2", false, TEXT)]
  expect(keptMessageId(entries, 12, false)).toBe("a2")
  expect(keptMessageId(entries, 22, false)).toBe("u2")
})

it("keeps nothing when a single entry is larger than the keep budget", () => {
  expect(keptMessageId([entry("u1", true, "a".repeat(100))], 10, false)).toBeNull()
})

it("keeps the only exchange when an earlier summary already kept recent text, and nothing otherwise", () => {
  const entries = [entry("u1", true, TEXT)]
  expect(keptMessageId(entries, 100, true)).toBe("u1")
  expect(keptMessageId(entries, 100, false)).toBeNull()
})

it("has no boundary without entries", () => {
  expect(keptMessageId([], 100, false)).toBeNull()
})
