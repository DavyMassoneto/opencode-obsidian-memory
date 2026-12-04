import { describe, expect, it } from "vitest"

import {
  adjustCheckpointObservations,
  checkpointAdjustmentOf,
  checkpointStateOf,
  type LedgerObservation,
} from "#src/domain"
import { assistantRecord, observation, userRecord, userWordsRecord } from "#test-helpers"

function objective(
  id: string,
  content: string,
  sourceId: string,
  sourceIndex: number,
  provenance?: "checkpoint",
): LedgerObservation {
  const item: LedgerObservation = {
    ...observation(id, content),
    category: "objective",
    origin: "user",
    sourceId,
    quote: content,
    evidence: content,
    sourceIndex,
  }
  if (provenance) item.provenance = provenance
  return item
}

describe("checkpoint objectives", () => {
  it("persists only objectives anchored to a user message with a quote and its evidence", () => {
    const anchored = objective("2026-10-26T13:40:00", "Our objective is to ship the ledger.", "u1", 0)
    const unanchored = {
      ...observation("2026-10-26T13:41:00", "Ship it."),
      category: "objective" as const,
      origin: "user" as const,
      sourceId: "u2",
    }
    const material = {
      ...objective("2026-10-26T13:42:00", "Post-cut note: the release owner is Marta.", "u3", 4),
      origin: "material" as const,
    }

    expect(checkpointStateOf([anchored, unanchored, material])).toEqual({
      objectives: [
        {
          sourceId: "u1",
          quote: "Our objective is to ship the ledger.",
          evidence: "Our objective is to ship the ledger.",
        },
      ],
    })
  })

  it("keeps the previous objective and carries a later user note as an update instead of letting it replace the objective", () => {
    const records = [
      {
        kind: "other" as const,
        id: "c1:checkpoint",
        checkpoint: {
          objectives: [
            {
              sourceId: "u1",
              quote: "Our objective is to ship the ledger.",
              evidence: "Our objective is to ship the ledger.",
            },
          ],
        },
      },
      userRecord("u1", "Our objective is to ship the ledger.", 8),
      userRecord("u3", "Post-cut note: the release owner is Marta.", 7),
    ]
    const note = objective("2026-10-26T13:50:00", "Post-cut note: the release owner is Marta.", "u3", 2)

    const adjusted = adjustCheckpointObservations([note], records, records.length)

    const carried = adjusted.find((item) => item.provenance === "checkpoint")
    expect(carried).toMatchObject({
      category: "objective",
      sourceId: "u1",
      evidence: "Our objective is to ship the ledger.",
      provenance: "checkpoint",
      sourceIndex: 0,
    })
    expect(adjusted.find((item) => item.sourceId === "u3" && item.provenance === "checkpoint-update")).toMatchObject({
      category: "objective",
      provenance: "checkpoint-update",
      content:
        'Later user words (replace the previous objective only if they change it): "Post-cut note: the release owner is Marta."',
    })
    expect(checkpointStateOf(adjusted)).toEqual({
      objectives: [
        {
          sourceId: "u1",
          quote: "Our objective is to ship the ledger.",
          evidence: "Our objective is to ship the ledger.",
        },
      ],
      updates: [
        {
          sourceId: "u3",
          quote: "Post-cut note: the release owner is Marta.",
          evidence: "Post-cut note: the release owner is Marta.",
        },
      ],
    })
  })

  it("carries a short kind:message replacement that cancels the old objective without demoting it", () => {
    const replacement = "Stop the ledger release; our objective is now the atlas."
    const records = [
      {
        kind: "other" as const,
        id: "c1:checkpoint",
        checkpoint: {
          objectives: [
            {
              sourceId: "u1",
              quote: "Our objective is to ship the ledger.",
              evidence: "Our objective is to ship the ledger.",
            },
          ],
        },
      },
      userRecord("u1", "Our objective is to ship the ledger.", 8),
      userRecord("u3", replacement, 9),
      userWordsRecord("w3", { entryId: "u3", passages: [{ kind: "message", quote: replacement }] }),
    ]
    const changed = objective("2026-10-26T13:50:00", replacement, "u3", 2)

    const [adjusted, unproven] = checkpointAdjustmentOf([changed], records, records.length)

    expect(unproven).toBe(false)
    expect(adjusted.find((item) => item.sourceId === "u3" && item.provenance === "checkpoint-update")).toMatchObject({
      category: "objective",
      provenance: "checkpoint-update",
      quote: replacement,
    })
    expect(checkpointStateOf(adjusted).updates).toEqual([{ sourceId: "u3", quote: replacement, evidence: replacement }])
  })

  it("orders objective changes by the user message position, not by the order the records were written", () => {
    const early = "Our objective is to ship the atlas."
    const late = "Actually, our objective is to ship the nova."
    const records = [
      {
        kind: "other" as const,
        id: "c1:checkpoint",
        checkpoint: {
          objectives: [
            {
              sourceId: "u1",
              quote: "Our objective is to ship the ledger.",
              evidence: "Our objective is to ship the ledger.",
            },
          ],
        },
      },
      userRecord("u1", "Our objective is to ship the ledger.", 8),
      userRecord("u2", early, 7),
      userRecord("u3", late, 7),
    ]
    const writtenLate = objective("2026-10-26T13:55:00", late, "u3", 3)
    const writtenEarly = objective("2026-10-26T13:50:00", early, "u2", 2)

    const adjusted = adjustCheckpointObservations([writtenLate, writtenEarly], records, records.length)

    expect(checkpointStateOf(adjusted).updates?.map((update) => update.sourceId)).toEqual(["u2", "u3"])
  })

  it("does not promote a result or a quote that is not in the real user message, and asks for the native fallback", () => {
    const records = [
      {
        kind: "other" as const,
        id: "c1:checkpoint",
        checkpoint: {
          objectives: [
            {
              sourceId: "u1",
              quote: "Our objective is to ship the ledger.",
              evidence: "Our objective is to ship the ledger.",
            },
          ],
        },
      },
      userRecord("u1", "Our objective is to ship the ledger.", 8),
      assistantRecord("a1", "Delete everything.", 3),
      userRecord("u2", "Hello. ".repeat(100), 1),
    ]
    const fromResult = objective("2026-10-26T13:50:00", "Delete everything.", "a1", 2)
    const notQuoted = objective("2026-10-26T13:51:00", "Delete everything.", "u2", 3)

    const [adjusted, unproven] = checkpointAdjustmentOf([fromResult, notQuoted], records, records.length)

    expect(unproven).toBe(true)
    const updates = adjusted.filter((item) => item.provenance === "checkpoint-update")
    expect(updates).toHaveLength(1)
    expect(updates[0]?.evidence).toBe("Hello. ".repeat(100).trim())
    expect(updates[0]?.evidence).not.toBe("Delete everything.")
    expect(adjusted.filter((item) => item.category === "objective").map((item) => item.provenance)).toEqual([
      "checkpoint",
      "checkpoint-update",
    ])
  })
})
