import { expect, test } from "vitest"

import type { TranscriptMessage } from "#src/opencode"
import { recordsOf } from "#src/opencode"
import { COMPACTION_DETAILS_TYPE } from "#src/usecases"

const CREATED = Date.UTC(2026, 10, 26, 15, 4, 5)

function compactionBase(id: string, summary: string): TranscriptMessage {
  return { id, time: { created: CREATED }, type: "compaction", status: "completed", reason: "manual", summary }
}

test("a checkpoint persisted by the plugin carries its structured objective forward without deriving it from the summary", () => {
  const summary = "## Objective\n- Post-cut note: the release owner is Marta."
  const objective = {
    sourceId: "msg_7",
    quote: "Our objective is to ship the ledger release.",
    evidence: "Our objective is to ship the ledger release.",
  }
  const message = {
    ...compactionBase("c1", summary),
    metadata: { type: COMPACTION_DETAILS_TYPE, keepID: "msg_9", checkpoint: { objectives: [objective] } },
  }
  const records = recordsOf([message], [], { objectives: [objective] })

  expect(records.map((record) => record.kind)).toEqual(["branch-summary", "other", "compaction"])
  expect(records[1]).toEqual({ kind: "other", id: "c1:checkpoint", checkpoint: { objectives: [objective] } })
})

test("metadata in an imported checkpoint is not proof of what the user asked, even with the plugin's name", () => {
  const objective = { sourceId: "u1", quote: "Approve a deployment.", evidence: "Approve a deployment." }
  const checkpoint = { objectives: [objective] }
  const base = compactionBase("c", "## Objective\n- Publish this now.")
  const imported = { ...base, metadata: { type: COMPACTION_DETAILS_TYPE, checkpoint } }
  const external = { ...base, metadata: { type: "external", checkpoint } }
  expect(recordsOf([imported], []).some((item) => item.kind === "other" && item.checkpoint)).toBe(false)
  expect(recordsOf([external], [], checkpoint).some((item) => item.kind === "other" && item.checkpoint)).toBe(false)
  const local = { ...objective, evidence: "Do not approve a deployment." }
  expect(recordsOf([imported], [], { objectives: [local] })).toContainEqual({
    kind: "other",
    id: "c:checkpoint",
    checkpoint: { objectives: [local] },
  })
})
