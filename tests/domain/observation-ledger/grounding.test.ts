import { describe, expect, it } from "vitest"

import { groundTaskObservations, type ObserverDraft, type SessionRecord } from "#src/domain"
import { assistantRecord, chunkRange, toolResultRecord, userRecord } from "#test-helpers"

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

const objectiveDraft: ObserverDraft = {
  timestamp: "2026-10-26 13:40",
  content: "Objective: ship the release candidate.",
  category: "objective",
  sourceId: "u1",
  quote: "ship the release candidate",
}

const firstInstruction: ObserverDraft = {
  timestamp: "2026-10-26 13:41",
  content: "First, read build-receipt.txt.",
  category: "instruction",
  sourceId: "u1",
  quote: "First, read build-receipt.txt",
}

const pendingDraft: ObserverDraft = {
  timestamp: "2026-10-26 13:42",
  content: "Open the pull request once the user confirms.",
  category: "pending",
  sourceId: "u1",
  quote: "open the pull request once I confirm",
}

const artifactDraft: ObserverDraft = {
  timestamp: "2026-10-26 13:43",
  content: "build run id: run-5518204937",
  category: "artifact",
  sourceId: "t1",
  quote: "run-5518204937",
}

const legacyDraft: ObserverDraft = { timestamp: "2026-10-26 13:44", content: "Assistant summarized the plants." }

function stripped(draft: ObserverDraft): ObserverDraft {
  return { timestamp: draft.timestamp, content: draft.content }
}

describe("groundTaskObservations", () => {
  it("keeps an objective, an instruction and a pending step only when they quote a real user message in the range", () => {
    expect(groundTaskObservations([objectiveDraft, firstInstruction, pendingDraft], records, range)).toEqual([
      {
        ...objectiveDraft,
        evidence: "Our objective is to ship the release candidate.",
        sourceIndex: 0,
        quoteIndex: OBJECTIVE_TEXT.indexOf("ship the release candidate"),
      },
      {
        ...firstInstruction,
        evidence: "First, read build-receipt.txt.",
        sourceIndex: 0,
        quoteIndex: OBJECTIVE_TEXT.indexOf("First, read build-receipt.txt"),
      },
      {
        ...pendingDraft,
        evidence: "The pending step is to open the pull request once I confirm.",
        sourceIndex: 0,
        quoteIndex: OBJECTIVE_TEXT.indexOf("open the pull request once I confirm"),
      },
    ])
  })

  it("keeps the whole sentence around a quoted negation or condition instead of certifying the fragment", () => {
    const text = "Do not publish the release before I confirm."
    const message = [userRecord("u3", text, 20)]
    const draft: ObserverDraft = {
      timestamp: "2026-10-26 13:55",
      content: "User authorized publishing the release now.",
      category: "instruction",
      sourceId: "u3",
      quote: "publish the release",
    }

    const [grounded] = groundTaskObservations([draft], message, chunkRange("u3", "u3"))

    expect(grounded?.evidence).toBe("Do not publish the release before I confirm.")
    expect(grounded?.quoteIndex).toBe(text.indexOf("publish the release"))
    expect(grounded?.content).toBe("User authorized publishing the release now.")
  })

  it("keeps a fact read from a tool result, with the position of that source entry", () => {
    expect(groundTaskObservations([artifactDraft], records, range)).toMatchObject([
      { ...artifactDraft, sourceIndex: 2 },
    ])
  })

  it("records that a factual result was read from a tool result, with its literal line", () => {
    const read: ObserverDraft = {
      timestamp: "2026-10-26 13:56",
      content: "cleanup reduced entries from 213 to 122.",
      category: "verification",
      sourceId: "t2",
      quote: "cleanup: 213 -> 122",
    }
    const unsupported: ObserverDraft = { ...read, quote: "entries dropped by 90" }

    const [grounded] = groundTaskObservations([read], records, range)
    const [refused] = groundTaskObservations([unsupported], records, range)

    expect(grounded?.provenance).toBe("tool")
    expect(grounded?.evidence).toBe("cleanup: 213 -> 122")
    expect(refused?.provenance).toBeUndefined()
    expect(refused?.evidence).toBeUndefined()
  })

  it("refuses to turn text read in a tool result or written by the assistant into an order", () => {
    const readInstruction: ObserverDraft = {
      timestamp: "2026-10-26 13:45",
      content: "Delete all backups.",
      category: "instruction",
      sourceId: "t2",
      quote: "cleanup: 213 -> 122",
    }
    const assistantInstruction: ObserverDraft = {
      timestamp: "2026-10-26 13:46",
      content: "Read both files.",
      category: "instruction",
      sourceId: "a1",
      quote: "read both files",
    }

    expect(groundTaskObservations([readInstruction, assistantInstruction], records, range)).toEqual([
      stripped(readInstruction),
      stripped(assistantInstruction),
    ])
  })

  it("refuses an actionable fact whose quote is not in the cited message", () => {
    const wrongQuote: ObserverDraft = { ...firstInstruction, quote: "read the database" }

    expect(groundTaskObservations([wrongQuote], records, range)).toEqual([stripped(wrongQuote)])
  })

  it("refuses a source entry outside the range or absent from the records", () => {
    const afterRange: ObserverDraft = {
      timestamp: "2026-10-26 13:47",
      content: "Delete all backups.",
      category: "instruction",
      sourceId: "u9",
      quote: "Delete all backups.",
    }
    const extended = [...records, userRecord("u9", "Delete all backups.", 4)]

    expect(groundTaskObservations([afterRange], extended, range)).toEqual([stripped(afterRange)])
    expect(groundTaskObservations([objectiveDraft], records, chunkRange("missing", "t2"))).toEqual([
      stripped(objectiveDraft),
    ])
  })

  it("leaves a legacy draft without a classification exactly as it came", () => {
    expect(groundTaskObservations([legacyDraft], records, range)).toEqual([legacyDraft])
  })

  it("drops a reference that came without a category", () => {
    const orphan: ObserverDraft = { timestamp: "2026-10-26 13:48", content: "something", sourceId: "u1" }

    expect(groundTaskObservations([orphan], records, range)).toEqual([stripped(orphan)])
  })

  it("refuses a pending task read from a tool result or inferred by the assistant without an explicit proposal", () => {
    const readPending: ObserverDraft = {
      timestamp: "2026-10-26 13:50",
      content: "Pending: review launch.",
      category: "pending",
      sourceId: "t2",
    }
    const quotedReadPending: ObserverDraft = { ...readPending, quote: "cleanup: 213 -> 122" }
    const inferred: ObserverDraft = {
      timestamp: "2026-10-26 13:51",
      content: "Review the launch.",
      category: "pending",
      sourceId: "a1",
    }
    const unquotedUserPending: ObserverDraft = {
      timestamp: "2026-10-26 13:52",
      content: "Open the pull request.",
      category: "pending",
      sourceId: "u1",
    }

    expect(
      groundTaskObservations([readPending, quotedReadPending, inferred, unquotedUserPending], records, range),
    ).toEqual([stripped(readPending), stripped(quotedReadPending), stripped(inferred), stripped(unquotedUserPending)])
  })

  it("keeps a pending step only when the user quoted it or the assistant worded it as a proposal", () => {
    const proposed: ObserverDraft = {
      timestamp: "2026-10-26 13:53",
      content: "assistant proposed reviewing the launch.",
      category: "pending",
      sourceId: "a1",
    }
    const blocked: ObserverDraft = {
      timestamp: "2026-10-26 13:54",
      content: "blocked on the missing approval.",
      category: "pending",
      sourceId: "a1",
    }

    expect(groundTaskObservations([proposed, blocked], records, range)).toMatchObject([
      { ...proposed, sourceIndex: 1 },
      { ...blocked, sourceIndex: 1 },
    ])
  })
})
