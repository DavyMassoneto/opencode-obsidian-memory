import { expect, test } from "vitest"

import { roundSaved } from "#src/opencode"
import type { AppliedWrite, ExplicitSave } from "#src/usecases"

function write(status: AppliedWrite["status"], operation: AppliedWrite["operation"]): AppliedWrite {
  return { operation, status, vault: "global", path: "tools/Use pnpm.md", detail: "" }
}

const OWED: ExplicitSave = { vault: "global", path: "tools/Use pnpm.md" }

test("a round that applied nothing and changed no note saved nothing", () => {
  expect(roundSaved([], [])).toBe(false)
})

test("a round whose writes were all refused saved nothing", () => {
  expect(roundSaved([write("conflict", "add"), write("refused", "update")], [])).toBe(false)
})

test("a round with one applied write saved something", () => {
  expect(roundSaved([write("applied", "add"), write("conflict", "update")], [])).toBe(true)
})

test("a round that only archived a note still saved something", () => {
  expect(roundSaved([write("applied", "archive")], [])).toBe(true)
})

test("a round with a note it still owed saved something", () => {
  expect(roundSaved([], [OWED])).toBe(true)
})
