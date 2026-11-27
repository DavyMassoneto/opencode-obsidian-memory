import { expect, test } from "vitest"

import { layaServerUnavailableReason, measureGate, measureRelevance, variantSummary } from "#test-helpers"

const unavailable = await layaServerUnavailableReason()

test("measures Laya separation for the gate and for relevance on a live laya-serve", async (context) => {
  if (unavailable) return context.skip(unavailable)
  const gate = await measureGate()
  const relevance = await measureRelevance()
  console.info(
    [
      "### Gate",
      variantSummary("noul with labels A/B (shipped)", gate),
      "### Relevance",
      variantSummary("plain noul (shipped)", relevance),
    ].join("\n\n"),
  )
  expect(gate).toHaveLength(60)
  expect(relevance).toHaveLength(48)
}, 900_000)
