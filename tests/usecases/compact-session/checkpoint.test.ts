import { expect, test } from "vitest"

import { compactSession } from "#src/usecases"
import { compactionFixture, observation, observationsRecord, turn, userRecord } from "#test-helpers"

const COMPACTION = { atContextTokens: 1000, mapTokens: 2000 }

test("the first compaction persists the objective it found in the observed user message", async () => {
  const { context } = await compactionFixture(COMPACTION)
  const objective = {
    ...observation("2026-10-26T13:40:00", "Our objective is to ship the ledger release."),
    category: "objective" as const,
    sourceId: "r1",
    quote: "Our objective is to ship the ledger release.",
    evidence: "Our objective is to ship the ledger release.",
    sourceIndex: 0,
  }
  const records = [
    userRecord("r1", "Our objective is to ship the ledger release.", 10),
    turn(2, 10),
    observationsRecord("o1", "r1", "r2", [objective]),
    turn(3, 10),
    turn(4, 10),
  ]

  const result = await compactSession({ records, keepID: "r3" }, context)

  if (!result.succeeded) throw new Error(`compaction refused: ${result.reason}`)
  expect(result.output.checkpoint).toEqual({
    objectives: [
      {
        sourceId: "r1",
        quote: "Our objective is to ship the ledger release.",
        evidence: "Our objective is to ship the ledger release.",
      },
    ],
  })
})

test("a checkpoint objective survives a later user note that the observer classified as objective", async () => {
  const { context } = await compactionFixture(COMPACTION)
  const checkpoint = {
    kind: "other" as const,
    id: "c1:checkpoint",
    checkpoint: {
      objectives: [
        {
          sourceId: "r1",
          quote: "Our objective is to ship the ledger release.",
          evidence: "Our objective is to ship the ledger release.",
        },
      ],
    },
  }
  const note = {
    ...observation("2026-10-26T13:50:00", "Post-cut note: the release owner is Marta."),
    category: "objective" as const,
    sourceId: "r3",
    quote: "Post-cut note: the release owner is Marta.",
    evidence: "Post-cut note: the release owner is Marta.",
    sourceIndex: 4,
  }
  const records = [
    checkpoint,
    turn(1, 10),
    turn(2, 10),
    observationsRecord("o1", "r1", "r2", []),
    userRecord("r3", "Post-cut note: the release owner is Marta.", 10),
    observationsRecord("o2", "r3", "r3", [note]),
    turn(4, 10),
  ]

  const result = await compactSession({ records, keepID: "r4" }, context)

  if (!result.succeeded) throw new Error(`compaction refused: ${result.reason}`)
  expect(result.output.checkpoint).toEqual({
    objectives: [
      {
        sourceId: "r1",
        quote: "Our objective is to ship the ledger release.",
        evidence: "Our objective is to ship the ledger release.",
      },
    ],
    updates: [
      {
        sourceId: "r3",
        quote: "Post-cut note: the release owner is Marta.",
        evidence: "Post-cut note: the release owner is Marta.",
      },
    ],
  })
  const summary = result.output.summary
  expect(summary).toContain("## Objective\n- Our objective is to ship the ledger release.")
  expect(summary).toContain(
    'Later user words (replace the previous objective only if they change it): "Post-cut note: the release owner is Marta."',
  )
  expect(summary).not.toContain("## Objective\n- Post-cut note: the release owner is Marta.")
})
