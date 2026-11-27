import { describe, expect, it } from "vitest"

import { rawTokensSinceLastCompaction } from "#src/domain"
import { compactionRecord, conversation, observation, observationsRecord, turn } from "#test-helpers"

const seen = observation("2026-10-26T13:35:00", "seen")

describe("rawTokensSinceLastCompaction", () => {
  it("raw tokens count from the first kept entry of the last compaction, or all entries when there is none", () => {
    const withCompaction = [
      turn(1, 10),
      turn(2, 10),
      turn(3, 10),
      turn(4, 10),
      compactionRecord("c1", "r3"),
      turn(5, 10),
    ]

    expect(rawTokensSinceLastCompaction(conversation(3, 10))).toBe(30)
    expect(rawTokensSinceLastCompaction(withCompaction)).toBe(30)
  })

  it("when the first kept entry is not on the branch the count starts after the compaction entry", () => {
    const records = [turn(1, 10), turn(2, 10), compactionRecord("c1", "gone"), turn(3, 10)]

    expect(rawTokensSinceLastCompaction(records)).toBe(10)
  })

  it("only the last compaction counts, and entries that are not sources add nothing", () => {
    const records = [
      turn(1, 10),
      turn(2, 10),
      compactionRecord("c1", "r1"),
      turn(3, 10),
      compactionRecord("c2", "r3"),
      observationsRecord("o1", "r1", "r2", [seen]),
      turn(4, 10),
    ]

    expect(rawTokensSinceLastCompaction(records)).toBe(20)
  })
})
