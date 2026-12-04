import { describe, expect, it } from "vitest"

import { checkpointAdjustmentOf, checkpointStateOf, type LedgerObservation } from "#src/domain"
import { observation, userRecord } from "#test-helpers"

const MESSAGE = "Do not ship the old release; switch to the new one."

function checkpointRecords(message: string) {
  return [
    {
      kind: "other" as const,
      id: "c1:checkpoint",
      checkpoint: {
        objectives: [
          {
            sourceId: "u1",
            quote: "Our objective is to ship the old release.",
            evidence: "Our objective is to ship the old release.",
          },
        ],
      },
    },
    userRecord("u1", "Our objective is to ship the old release.", 8),
    userRecord("u2", message, 9),
  ]
}

function updateObjective(quote: string, evidence: string): LedgerObservation {
  return {
    ...observation("2026-10-26T13:50:00", quote),
    category: "objective",
    origin: "user",
    sourceId: "u2",
    quote,
    evidence,
    sourceIndex: 2,
  }
}

describe("checkpoint update evidence", () => {
  it("shows the full evidence sentence for a partial-quote cancellation and restores it on later cuts", () => {
    const quote = "ship the old release"
    const records = checkpointRecords(MESSAGE)
    const cancellation = updateObjective(quote, MESSAGE)

    const [adjusted, unproven] = checkpointAdjustmentOf([cancellation], records, records.length)

    expect(unproven).toBe(false)
    const update = adjusted.find((item) => item.provenance === "checkpoint-update")
    expect(update?.content).toContain(MESSAGE)
    expect(update?.content).not.toBe(quote)
    const state = checkpointStateOf(adjusted)
    expect(state.updates).toEqual([{ sourceId: "u2", quote: MESSAGE, evidence: MESSAGE }])

    const restored = checkpointAdjustmentOf(
      [],
      [{ kind: "other" as const, id: "c2:checkpoint", checkpoint: state }, ...records.slice(1)],
      3,
    )
    const carried = restored[0].find((item) => item.provenance === "checkpoint-update")
    expect(carried?.content).toContain(MESSAGE)
  })

  it("rejects a disjoint quote and evidence pair even when both occur in the message", () => {
    const message = MESSAGE.repeat(8)
    const records = checkpointRecords(message)
    const disjoint = updateObjective("switch to the new one", "Do not ship the old release")

    const [adjusted, unproven] = checkpointAdjustmentOf([disjoint], records, records.length)

    expect(unproven).toBe(true)
    const update = adjusted.find((item) => item.provenance === "checkpoint-update")
    expect(update?.evidence).toBe(message.trim())
    expect(update?.evidence).not.toBe("Do not ship the old release")
  })

  it("carries a short objective change classified as instruction and restores it after another cut", () => {
    const records = checkpointRecords(MESSAGE)
    const instruction: LedgerObservation = {
      ...updateObjective("switch to the new one", MESSAGE),
      category: "instruction",
    }

    const [adjusted, unproven] = checkpointAdjustmentOf([instruction], records, records.length)

    expect(unproven).toBe(false)
    const update = adjusted.find((item) => item.provenance === "checkpoint-update")
    expect(update?.content).toContain(MESSAGE)
    const state = checkpointStateOf(adjusted)
    expect(state.updates).toEqual([{ sourceId: "u2", quote: MESSAGE, evidence: MESSAGE }])

    const restored = checkpointAdjustmentOf(
      [],
      [{ kind: "other" as const, id: "c2:checkpoint", checkpoint: state }, ...records.slice(1)],
      3,
    )
    expect(restored[0].find((item) => item.provenance === "checkpoint-update")?.content).toContain(MESSAGE)
  })

  it("carries a short objective change with no observation draft at all", () => {
    const records = checkpointRecords(MESSAGE)

    const [adjusted, unproven] = checkpointAdjustmentOf([], records, records.length)

    expect(unproven).toBe(false)
    const update = adjusted.find((item) => item.provenance === "checkpoint-update")
    expect(update?.content).toContain(MESSAGE)
    expect(checkpointStateOf(adjusted).updates).toEqual([{ sourceId: "u2", quote: MESSAGE, evidence: MESSAGE }])
  })

  it("carries a long 710-character cancellation with no draft as neutral user words", () => {
    const detail = "Background detail. "
    const message = `Create the catalog. ${detail.repeat(35)}Cancel the catalog and produce the report instead.`
    expect(message.length).toBeGreaterThan(700)
    const records = checkpointRecords(message)

    const [adjusted, unproven] = checkpointAdjustmentOf([], records, records.length)

    expect(unproven).toBe(false)
    const update = adjusted.find((item) => item.provenance === "checkpoint-update")
    expect(update?.evidence).toBe(message)
    expect(update?.content).toContain("Cancel the catalog and produce the report instead.")
    expect(checkpointStateOf(adjusted).objectives).toEqual([
      {
        sourceId: "u1",
        quote: "Our objective is to ship the old release.",
        evidence: "Our objective is to ship the old release.",
      },
    ])
  })

  it("carries a separate reply OK as neutral words without making it the objective", () => {
    const records = [...checkpointRecords(MESSAGE), userRecord("u3", "reply OK", 2)]

    const [adjusted, unproven] = checkpointAdjustmentOf([], records, records.length)

    expect(unproven).toBe(false)
    const updates = adjusted.filter((item) => item.provenance === "checkpoint-update")
    expect(updates.map((item) => item.sourceId)).toEqual(["u2", "u3"])
    expect(updates.find((item) => item.sourceId === "u3")?.evidence).toBe("reply OK")
    expect(checkpointStateOf(adjusted).objectives).toHaveLength(1)
  })

  it("falls back to the native cut when the later user words exceed the update budget", () => {
    const huge = "x ".repeat(6000)
    const records = checkpointRecords(huge)

    const [adjusted, fallback] = checkpointAdjustmentOf([], records, records.length)

    expect(fallback).toBe(true)
    expect(adjusted.some((item) => item.provenance === "checkpoint-update")).toBe(false)
    expect(adjusted.filter((item) => item.category === "objective").map((item) => item.provenance)).toEqual([
      "checkpoint",
    ])
  })

  it("carries the measured 710-character cancellation on a two-record cut with no draft", () => {
    const detail = "Background detail. "
    const message = `Create the catalog. ${detail.repeat(35)}Cancel the catalog and produce the report instead.`
    const records = [
      {
        kind: "other" as const,
        id: "c1:checkpoint",
        checkpoint: {
          objectives: [
            {
              sourceId: "u1",
              quote: "Create the catalog.",
              evidence: "Create the catalog.",
            },
          ],
        },
      },
      userRecord("u2", message, 180),
    ]

    const [adjusted, fallback] = checkpointAdjustmentOf([], records, 2)

    expect(fallback).toBe(false)
    const update = adjusted.find((item) => item.provenance === "checkpoint-update")
    expect(update?.evidence).toBe(message)
    expect(update?.content).toContain("Cancel the catalog and produce the report instead.")
    expect(checkpointStateOf(adjusted).objectives).toEqual([
      { sourceId: "u1", quote: "Create the catalog.", evidence: "Create the catalog." },
    ])
  })
})
