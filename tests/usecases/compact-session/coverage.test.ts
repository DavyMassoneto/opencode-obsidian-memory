import { expect, test } from "vitest"

import { compactSession } from "#src/usecases"
import {
  compactionFixture,
  consolidatedRecord,
  expectRegistrationLeaseReleased,
  observation,
  observationsRecord,
  summaryOf,
  turn,
} from "#test-helpers"

const COMPACTION = { atContextTokens: 1000, mapTokens: 2000 }

const EARLY = observation("2026-10-26T13:35:00", "User asked to add a CSV export to the orders page.")
const LATER = observation("2026-10-26T13:40:00", "User stated CSV files must use a semicolon separator.")

const GAPS = [
  {
    name: "at the start of the prefix",
    keepID: "r5",
    records: [
      turn(1, 10),
      turn(2, 10),
      turn(3, 10),
      turn(4, 10),
      observationsRecord("o1", "r3", "r4", [EARLY]),
      turn(5, 10),
    ],
  },
  {
    name: "between observed chunks in the prefix",
    keepID: "r7",
    records: [
      turn(1, 10),
      turn(2, 10),
      turn(3, 10),
      turn(4, 10),
      turn(5, 10),
      turn(6, 10),
      turn(7, 10),
      observationsRecord("o1", "r1", "r2", [EARLY]),
      observationsRecord("o2", "r5", "r6", [LATER]),
    ],
  },
  {
    name: "between the last observed chunk and the kept boundary",
    keepID: "r5",
    records: [
      turn(1, 10),
      turn(2, 10),
      turn(3, 10),
      turn(4, 10),
      observationsRecord("o1", "r1", "r2", [EARLY]),
      turn(5, 10),
    ],
  },
]

test.each(GAPS)(
  "a gap $name is refused as not observed even when another chunk was observed",
  async ({ records, keepID }) => {
    const { context } = await compactionFixture(COMPACTION)

    expect(await compactSession({ records, keepID }, context)).toMatchObject({
      succeeded: false,
      reason: "not-observed",
      problems: [expect.any(String)],
    })
    await expectRegistrationLeaseReleased(context)
  },
)

test("an observation that crosses the kept boundary leaves its prefix uncovered and the compaction is refused", async () => {
  const { context } = await compactionFixture(COMPACTION)
  const records = [
    turn(1, 10),
    turn(2, 10),
    observationsRecord("o1", "r1", "r2", [EARLY]),
    turn(3, 10),
    turn(4, 10),
    turn(5, 10),
    observationsRecord("o2", "r3", "r5", [LATER]),
  ]

  expect(await compactSession({ records, keepID: "r4" }, context)).toMatchObject({
    succeeded: false,
    reason: "not-observed",
    problems: [expect.any(String)],
  })
  await expectRegistrationLeaseReleased(context)
})

test("an observation crossing the kept boundary does not block a prefix already covered before it", async () => {
  const { context } = await compactionFixture(COMPACTION)
  const records = [
    turn(1, 10),
    turn(2, 10),
    observationsRecord("o1", "r1", "r2", [EARLY]),
    turn(3, 10),
    turn(4, 10),
    turn(5, 10),
    observationsRecord("o2", "r3", "r5", [LATER]),
  ]

  const result = await compactSession({ records, keepID: "r3" }, context)

  expect(result).toMatchObject({ succeeded: true })
  expect(summaryOf(result)).toContain(EARLY.content)
  await expectRegistrationLeaseReleased(context)
})

test("a gap after the kept boundary is the kept tail and does not block the compaction", async () => {
  const { context } = await compactionFixture(COMPACTION)
  const records = [
    turn(1, 10),
    turn(2, 10),
    observationsRecord("o1", "r1", "r2", [EARLY]),
    turn(3, 10),
    turn(4, 10),
    turn(5, 10),
  ]

  const result = await compactSession({ records, keepID: "r3" }, context)

  expect(result).toMatchObject({ succeeded: true })
  expect(summaryOf(result)).toContain(EARLY.content)
  await expectRegistrationLeaseReleased(context)
})

test("with no kept boundary every source entry must be observed, including the end of the session", async () => {
  const { context } = await compactionFixture(COMPACTION)
  const records = [turn(1, 10), turn(2, 10), observationsRecord("o1", "r1", "r2", [EARLY]), turn(3, 10), turn(4, 10)]

  expect(await compactSession({ records, keepID: null }, context)).toMatchObject({
    succeeded: false,
    reason: "not-observed",
    problems: [expect.any(String)],
  })
  await expectRegistrationLeaseReleased(context)
})

test("with no kept boundary a fully observed session is summarized", async () => {
  const { context } = await compactionFixture(COMPACTION)
  const records = [turn(1, 10), turn(2, 10), observationsRecord("o1", "r1", "r2", [EARLY])]

  expect(summaryOf(await compactSession({ records, keepID: null }, context))).toContain(EARLY.content)
  await expectRegistrationLeaseReleased(context)
})

test("a later classified observation cannot certify that a pre-upgrade range was read in full", async () => {
  const { context } = await compactionFixture(COMPACTION)
  const old = observationsRecord("old", "r1", "r2", [EARLY])
  const artifact = { ...LATER, category: "artifact", sourceId: "r3", sourceIndex: 2 } as const
  const paged = { ...observationsRecord("new", "r3", "r3", [artifact]), allPagesRead: true } as const
  const records = [turn(1, 10), turn(2, 3000), turn(3, 10), old, paged]

  expect(await compactSession({ records, keepID: null }, context)).toMatchObject({
    succeeded: true,
    output: { fallback: true },
  })
  const readInFull = { ...observationsRecord("reobserved", "r1", "r2", []), allPagesRead: true } as const
  expect(await compactSession({ records: [...records, readInFull], keepID: null }, context)).toMatchObject({
    succeeded: true,
    output: { fallback: false },
  })
})

test("a fully observed prefix whose observations are consolidated is summarized from the consolidated block", async () => {
  const { context } = await compactionFixture(COMPACTION)
  const records = [
    turn(1, 10),
    turn(2, 10),
    observationsRecord("o1", "r1", "r2", [EARLY]),
    consolidatedRecord("c1", [EARLY.id], "The user ordered the bot into production."),
  ]

  const result = await compactSession({ records, keepID: null }, context)

  expect(result).toMatchObject({ succeeded: true })
  expect(summaryOf(result)).toContain("## Consolidated observations")
  expect(summaryOf(result)).toContain(EARLY.content)
  await expectRegistrationLeaseReleased(context)
})

test("a fully observed prefix with nothing to report is refused as not observed", async () => {
  const { context } = await compactionFixture(COMPACTION)
  const records = [turn(1, 10), turn(2, 10), observationsRecord("o1", "r1", "r2", [])]

  expect(await compactSession({ records, keepID: null }, context)).toMatchObject({
    succeeded: false,
    reason: "not-observed",
    problems: [expect.any(String)],
  })
  await expectRegistrationLeaseReleased(context)
})
