import { describe, expect, it } from "vitest"

import { groundTaskObservations, inventoryDrafts, type ObserverDraft, type SessionRecord } from "#src/domain"
import { assistantRecord, branchSummaryRecord, chunkRange, shellRecord, toolResultRecord } from "#test-helpers"

const timestamp = "2026-11-27 10:00"

function readRecord(id: string, output: string, path: string): SessionRecord {
  return { ...toolResultRecord(id, "read", output, 100), readPath: path }
}

function rangeOf(record: SessionRecord) {
  return chunkRange(record.id, record.id)
}

const inventory = [
  "1: api version: 1.4.0",
  "2: web version: 2.7.0-rc.1",
  "3: artifact name: bundle-alpha.tgz",
  "4: build id: build-42",
]

describe("inventoryDrafts", () => {
  it("records every compact field even when the observer cites only one of them", () => {
    const output = ["seen: 1.4.0", "", ...inventory, "5: log: step 1 done", "6: log: step 2 done"].join("\n")
    const record = readRecord("r1", output, "notes/inventory.txt")
    const existing: ObserverDraft[] = [
      { timestamp, content: "api version 1.4.0", category: "artifact", sourceId: "r1", quote: "1.4.0" },
    ]

    const drafts = inventoryDrafts([record], rangeOf(record), timestamp, existing)
    const [block] = drafts

    expect(drafts).toHaveLength(1)
    for (const line of inventory) expect(block?.content).toContain(line)
    expect(block?.content).not.toContain("log: step")
    expect(block?.category).toBe("artifact")
    expect(block?.sourceId).toBe("r1")
    expect(block?.timestamp).toBe(timestamp)

    const [grounded] = groundTaskObservations(drafts, [record], rangeOf(record))
    for (const line of inventory) expect(grounded?.evidence).toContain(line)
    expect(grounded?.evidence).toContain('read "notes/inventory.txt":')
  })

  it("drops a numbered template repeated before the inventory", () => {
    const output = ["10: task 87: no change", "11: task 88: no change", ...inventory.slice(0, 2)].join("\n")
    const record = readRecord("r1", output, "notes/inventory.txt")

    const drafts = inventoryDrafts([record], rangeOf(record), timestamp, [])

    expect(drafts).toHaveLength(1)
    expect(drafts[0]?.content).toBe("1: api version: 1.4.0; 2: web version: 2.7.0-rc.1")
  })

  it("splits an inventory at the field and character limits", () => {
    const fields = ["alpha", "beta", "gamma", "delta", "epsilon", "zeta"].map(
      (name, index) => `${index + 1}: ${name} field: value-${index + 1}`,
    )
    const record = readRecord("r1", fields.join("\n"), "notes/inventory.txt")

    const drafts = inventoryDrafts([record], rangeOf(record), timestamp, [])

    expect(drafts.map((draft) => draft.content.split("; ").length)).toEqual([4, 2])
    for (const draft of drafts) expect(draft.content.length).toBeLessThanOrEqual(320)
  })

  it("ignores prose, commands and material that is not a completed read", () => {
    const prose = readRecord("r1", "api version: 1.4.0\nplease approve the release\nweb version: 2.7.0-rc.1", "f")
    const assistant = { ...assistantRecord("a1", "api version: 1.4.0\nweb version: 2.7.0-rc.1", 5), readPath: "f" }
    const command = { ...shellRecord("s1", "api version: 1.4.0\nweb version: 2.7.0-rc.1", 5), readPath: "f" }
    const branch = branchSummaryRecord("b1", "api version: 1.4.0\nweb version: 2.7.0-rc.1", 5)
    const withoutPath = toolResultRecord("t1", "read", inventory.join("\n"), 20)

    expect(inventoryDrafts([prose], rangeOf(prose), timestamp, [])).toEqual([])
    expect(inventoryDrafts([assistant], rangeOf(assistant), timestamp, [])).toEqual([])
    expect(inventoryDrafts([command], rangeOf(command), timestamp, [])).toEqual([])
    expect(inventoryDrafts([branch], rangeOf(branch), timestamp, [])).toEqual([])
    expect(inventoryDrafts([withoutPath], rangeOf(withoutPath), timestamp, [])).toEqual([])
  })

  it("keeps the fifth field when a block boundary splits the inventory", () => {
    const output = [
      "1: alpha: value-a",
      "2: beta: value-b",
      "3: gamma: value-c",
      "4: delta: value-d",
      "5: epsilon: value-e",
    ].join("\n")
    const record = readRecord("r1", output, "five.txt")

    const drafts = inventoryDrafts([record], rangeOf(record), timestamp, [])

    expect(drafts.some((draft) => draft.content.includes("5: epsilon: value-e"))).toBe(true)
  })

  it("limits the content per source while keeping the first and last blocks", () => {
    const names = Array.from({ length: 200 }, (_, index) => {
      const low = String.fromCharCode(97 + (index % 26))
      const high = String.fromCharCode(97 + Math.floor(index / 26))
      return `name-${low}${high}`
    })
    const output = names.map((name, index) => `${index + 1}: ${name}: value-${index}`).join("\n")
    const record = readRecord("r1", output, "big.txt")

    const drafts = inventoryDrafts([record], rangeOf(record), timestamp, [])
    const total = drafts.reduce((sum, draft) => sum + draft.content.length, 0)

    expect(total).toBeLessThanOrEqual(640)
    expect(drafts.some((draft) => draft.content.includes("value-0"))).toBe(true)
    expect(drafts.some((draft) => draft.content.includes("value-199"))).toBe(true)
  })

  it("coalesces only real evidence from the same source", () => {
    const record = readRecord("r1", inventory.join("\n"), "notes/inventory.txt")
    const covered: ObserverDraft[] = [
      {
        timestamp,
        content: "the receipt was read",
        category: "artifact",
        sourceId: "r1",
        quote: "1: api version: 1.4.0",
      },
    ]
    const paraphrase: ObserverDraft[] = [{ timestamp, content: inventory.join("; "), category: "artifact" }]
    const verification: ObserverDraft[] = [
      {
        timestamp,
        content: "the receipt was verified",
        category: "verification",
        sourceId: "r1",
        quote: "1: api version: 1.4.0",
      },
    ]
    const done: ObserverDraft[] = [
      {
        timestamp,
        content: "the receipt was completed",
        category: "done",
        sourceId: "r1",
        quote: "1: api version: 1.4.0",
      },
    ]

    expect(inventoryDrafts([record], rangeOf(record), timestamp, covered)).toEqual([])
    expect(inventoryDrafts([record], rangeOf(record), timestamp, paraphrase)).toHaveLength(1)
    expect(inventoryDrafts([record], rangeOf(record), timestamp, verification)).toHaveLength(1)
    expect(inventoryDrafts([record], rangeOf(record), timestamp, done)).toHaveLength(1)
  })

  it("does not discard a read inventory because the observer mistook it for a user instruction", () => {
    const record = readRecord("r1", inventory.join("\n"), "notes/inventory.txt")
    const draft: ObserverDraft = {
      timestamp,
      content: "Make the first version mandatory.",
      category: "instruction",
      sourceId: record.id,
      quote: "1: api version: 1.4.0",
    }
    const range = rangeOf(record)
    const supplemental = inventoryDrafts([record], range, timestamp, [draft])
    const facts = groundTaskObservations(supplemental, [record], range)
    expect(facts[0]?.evidence).toContain("4: build id: build-42")
    expect(facts[0]?.provenance).toBe("tool")
    expect(facts[0]?.category).toBe("artifact")
  })

  it("keeps the origin of two distinctly named files with the same inventory", () => {
    const first = readRecord("r1", inventory.join("\n"), "first.txt")
    const second = readRecord("r2", inventory.join("\n"), "second.txt")

    const drafts = inventoryDrafts([first, second], chunkRange("r1", "r2"), timestamp, [])

    expect(drafts).toHaveLength(2)
    expect(drafts.map((draft) => draft.sourceId)).toEqual(["r1", "r2"])
  })
})
