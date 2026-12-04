import { expect, it } from "vitest"

import { groundTaskObservations, type ObserverDraft } from "#src/domain"
import { chunkRange, toolResultRecord } from "#test-helpers"

function evidenceFrom(output: string, quote: string): string | undefined {
  const record = toolResultRecord("r", "read", output, 100)
  const draft: ObserverDraft = {
    timestamp: "2026-11-27 10:00",
    content: "Result",
    category: "artifact",
    sourceId: "r",
    quote,
  }
  return groundTaskObservations([draft], [record], chunkRange("r", "r"))[0]?.evidence
}

it("leaves out the end of a repeated log immediately before the cited fields", () => {
  const output = "8: task 87: no change\n9: task 88: no change\n10: target: beta\n11: digest: 120a"
  expect(evidenceFrom(output, "target: beta")).toBe("10: target: beta; 11: digest: 120a")
})

it("counts field separators toward the excerpt budget without omitting the cited field", () => {
  const fields = ["a", "b", "c", "d"].map((name) => `${name}: ${"w".repeat(77)}`)
  const excerpt = evidenceFrom(fields.join("\n"), "b: w")
  expect(excerpt).toContain(fields[1])
  expect(excerpt?.length).toBeLessThanOrEqual(320)
})

it("does not certify an arbitrarily long passage by splitting its quote across lines", () => {
  const passage = ["key: before", "z".repeat(400), "key: after"].join("\n")
  expect(evidenceFrom(passage, passage)).toBeUndefined()
})
