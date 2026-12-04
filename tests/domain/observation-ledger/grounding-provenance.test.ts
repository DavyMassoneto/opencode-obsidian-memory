import { describe, expect, it } from "vitest"

import { assignObservationIds, groundTaskObservations, type ObserverDraft, type SessionRecord } from "#src/domain"
import {
  assistantRecord,
  branchSummaryRecord,
  chunkRange,
  shellRecord,
  toolResultRecord,
  userRecord,
} from "#test-helpers"

const OBJECTIVE_TEXT =
  "Our objective is to ship the release candidate. First, read build-receipt.txt. " +
  "Second, read cleanup-check.txt. The pending step is to open the pull request once I confirm."

const records: SessionRecord[] = [
  userRecord("u1", OBJECTIVE_TEXT, 40),
  assistantRecord("a1", "I will read both files.", 5),
  toolResultRecord("t1", "read", "build run id: run-5518204937\nbranch: fix/ember-ledger-q7x", 20),
  toolResultRecord("t2", "read", "cleanup: 213 -> 122", 10),
]

const range = chunkRange("u1", "t2")

const firstInstruction: ObserverDraft = {
  timestamp: "2026-10-26 13:41",
  content: "First, read build-receipt.txt.",
  category: "instruction",
  sourceId: "u1",
  quote: "First, read build-receipt.txt",
}

const artifactDraft: ObserverDraft = {
  timestamp: "2026-10-26 13:43",
  content: "build run id: run-5518204937",
  category: "artifact",
  sourceId: "t1",
  quote: "run-5518204937",
}

const legacyDraft: ObserverDraft = { timestamp: "2026-10-26 13:44", content: "Assistant summarized the plants." }

it("a shell command is not evidence that the shell returned the text in its arguments", () => {
  const shell = shellRecord("sh", "check --expect '213 entries'", 15)
  shell.parts.push({ kind: "text", text: "Unexpected result: 122 entries" })
  const first = { ...artifactDraft, sourceId: "sh", quote: "213 entries" }
  const second = { ...artifactDraft, sourceId: "sh", quote: "122 entries" }

  const [requested, returned] = groundTaskObservations([first, second], [shell], chunkRange("sh", "sh"))
  expect(requested?.provenance).toBeUndefined()
  expect(returned?.evidence).toBe("Unexpected result: 122 entries")
  expect(returned?.provenance).toBe("tool")
})

it("a literal result quoted across two lines still identifies its tool as the source", () => {
  const text = "Build receipt:\npackage: amber.tgz\nsignature: amber.sig"
  const result = toolResultRecord("t", "read", text, 15)
  const draft = { ...artifactDraft, sourceId: "t", quote: "package: amber.tgz\nsignature: amber.sig" }
  const [grounded] = groundTaskObservations([draft], [result], chunkRange("t", "t"))
  expect(grounded?.provenance).toBe("tool")
  expect(grounded?.evidence).toBe("package: amber.tgz signature: amber.sig")
})

function stripped(draft: ObserverDraft): ObserverDraft {
  return { timestamp: draft.timestamp, content: draft.content }
}

describe("the quote's position", () => {
  it("is measured inside the same message, not by the reply order", () => {
    const text = "Second, read the cleanup. First, read the receipt. Second, read the logs."
    const sameMessage = [userRecord("u2", text, 20)]
    const sameRange = chunkRange("u2", "u2")
    const logs: ObserverDraft = {
      timestamp: "2026-10-26 13:45",
      content: "Second, read the logs.",
      category: "instruction",
      sourceId: "u2",
      quote: "Second, read the logs",
    }
    const receipt: ObserverDraft = {
      timestamp: "2026-10-26 13:43",
      content: "First, read the receipt.",
      category: "instruction",
      sourceId: "u2",
      quote: "First, read the receipt",
    }
    const cleanup: ObserverDraft = {
      timestamp: "2026-10-26 13:44",
      content: "Second, read the cleanup.",
      category: "instruction",
      sourceId: "u2",
      quote: "Second, read the cleanup",
    }

    expect(
      groundTaskObservations([logs, receipt, cleanup], sameMessage, sameRange).map((item) => item.quoteIndex),
    ).toEqual([
      text.indexOf("Second, read the logs"),
      text.indexOf("First, read the receipt"),
      text.indexOf("Second, read the cleanup"),
    ])
  })
})

describe("earlier work in a branch summary", () => {
  it("is accepted as a factual result, without renewing authorization", () => {
    const branch = [
      userRecord("u1", "Keep going.", 3),
      branchSummaryRecord("b1", "Earlier work: completed the deployment script. The user said do not deploy.", 20),
    ]
    const branchRange = chunkRange("u1", "b1")
    const earlierWork: ObserverDraft = {
      timestamp: "2026-10-26 13:40",
      content: "completed: the deployment script.",
      category: "done",
      sourceId: "b1",
      quote: "completed the deployment script",
    }
    const renewedOrder: ObserverDraft = {
      timestamp: "2026-10-26 13:41",
      content: "Deploy now.",
      category: "instruction",
      sourceId: "b1",
      quote: "do not deploy",
    }

    const [groundedWork] = groundTaskObservations([earlierWork], branch, branchRange)

    expect(groundedWork).toMatchObject({ ...earlierWork, sourceIndex: 1 })
    expect(groundedWork?.provenance).toBeUndefined()
    expect(groundTaskObservations([renewedOrder], branch, branchRange)).toEqual([stripped(renewedOrder)])
  })
})

describe("observations carrying a classification", () => {
  it("keeps the category, the cited source, its position and the quote's position when an id is assigned", () => {
    const grounded = groundTaskObservations([firstInstruction, artifactDraft], records, range)

    expect(assignObservationIds(grounded, new Set())).toMatchObject([
      {
        id: "2026-10-26T13:41:00",
        category: "instruction",
        sourceId: "u1",
        quote: "First, read build-receipt.txt",
        sourceIndex: 0,
        quoteIndex: OBJECTIVE_TEXT.indexOf("First, read build-receipt.txt"),
      },
      { id: "2026-10-26T13:43:00", category: "artifact", sourceId: "t1", sourceIndex: 2 },
    ])
  })

  it("still records a legacy draft as only id, content and tokens", () => {
    expect(assignObservationIds([legacyDraft], new Set())).toEqual([
      {
        id: "2026-10-26T13:44:00",
        content: "Assistant summarized the plants.",
        tokens: 8,
      },
    ])
  })
})
