import { expect, test } from "vitest"

import { type RetrievalRequest, retrieveStep } from "#src/services"
import { observeList, observeRead, observeSearch } from "#src/usecases"
import { memoryReadFixture, omnirouteCompletion, putNote } from "#test-helpers"

const MODEL = "cc/claude-haiku-5-5"

test("the live session model batches independent gets and finishes by read index", async () => {
  const { context, vault } = await memoryReadFixture()
  const approval = await putNote(vault, "Get a production deployment approval", 1, "Ask the release lead to approve.")
  const rollback = await putNote(vault, "Roll back a failed production deployment", 2, "Restore the last signed build.")
  await putNote(vault, "Choose an editor theme", 3, "Use the dark theme.")
  const found = await observeSearch("global", "production deployment", context)
  const listing = await observeList("global", "tools", context)
  expect(found.kind).toBe("search")
  expect(listing.kind).toBe("listing")
  const request: RetrievalRequest = {
    context: { project: null, folder: context.workingFolder },
    query: "What approval is required for a production deployment and how do we roll it back if it fails?",
    observations: [found, listing],
    model: { provider: "omniroute", id: MODEL },
    signal: context.signal,
  }
  const complete = omnirouteCompletion(MODEL)

  const batch = await retrieveStep(request, complete)
  expect(batch).toEqual({
    succeeded: true,
    output: {
      actions: expect.arrayContaining([
        { action: "get", vault: "global", path: approval },
        { action: "get", vault: "global", path: rollback },
      ]),
    },
  })
  if (!batch.succeeded || !("actions" in batch.output)) throw new Error("Expected a read batch")
  for (const action of batch.output.actions) {
    if (action.action !== "get") continue
    const read = await observeRead({ vault: action.vault, path: action.path }, context)
    if (typeof read === "string") continue
    request.observations.push(read)
  }
  const indices = [approval, rollback].map((path) =>
    request.observations.findLastIndex((entry) => entry.kind === "read" && entry.path === path),
  )
  for (const index of indices) expect(index).toBeGreaterThan(1)

  const finish = await retrieveStep(request, complete)
  expect(finish).toEqual({ succeeded: true, output: { action: "finish", notes: expect.arrayContaining(indices) } })
})
