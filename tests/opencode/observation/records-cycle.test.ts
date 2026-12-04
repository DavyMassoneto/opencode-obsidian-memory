import { expect, test } from "vitest"

import type { TranscriptMessage } from "#src/opencode"
import { recordsOf } from "#src/opencode"
import { ledgerOf, localTimestamp, observerTextPages, rawTokensSinceLastCompaction, textTokens } from "#src/services"

const CREATED = Date.UTC(2026, 10, 26, 15, 4, 5)
const USER_TEXT = "In this project, always use the heading quill-delta-8157 for our recurring conversion reports."
const TOOL_RESULT = "Saved in Global: deployment/Deploy on Fridays.md"
const NOTE_PATH = "deployment/Deploy on Fridays.md"
const CALL_INPUT = { scope: "global", statement: "Deploy on Fridays" }
const MODEL = { providerID: "omniroute", id: "cc/claude-haiku-5-5" }

function userMessage(id: string, text: string): TranscriptMessage {
  return { id, time: { created: CREATED }, text, type: "user" }
}

function compactionBase(id: string, summary: string): TranscriptMessage {
  return { id, time: { created: CREATED }, type: "compaction", status: "completed", reason: "manual", summary }
}

test("a memory the assistant saved through the code mode tool still names its note", () => {
  const message: TranscriptMessage = {
    id: "msg_9",
    time: { created: CREATED },
    type: "assistant",
    agent: "build",
    model: MODEL,
    content: [
      {
        type: "tool",
        id: "call_0",
        name: "execute",
        state: {
          status: "completed",
          input: { code: "return await memory_add({ ... })" },
          content: [{ type: "text", text: TOOL_RESULT }],
          metadata: {
            toolCalls: [
              {
                tool: "memory_add",
                status: "completed",
                input: {
                  ...CALL_INPUT,
                  folder: "deployment",
                  type: "rule",
                  body: "Deploy releases on Fridays only.",
                  dontForget: false,
                },
              },
            ],
            truncated: false,
          },
        },
        time: { created: CREATED },
      },
    ],
  }
  const records = recordsOf([userMessage("msg_1", "Remember the deploy rule."), message], [])
  expect(records.map((record) => record.id)).toEqual(["msg_1", "msg_9", "msg_9#call_0", "msg_9#call_0#0"])
  expect(records.at(-1)).toEqual({
    kind: "message",
    id: "msg_9#call_0#0",
    role: "toolResult",
    toolName: "memory_add",
    localTime: localTimestamp(CREATED),
    tokens: 0,
    parts: [],
    saved: { vault: "global", path: NOTE_PATH },
  })
})

test("a completed compaction the plugin wrote becomes the last compaction record, so the raw count restarts there", () => {
  const compaction: TranscriptMessage = {
    id: "c1",
    time: { created: CREATED },
    type: "compaction",
    status: "completed",
    reason: "manual",
    summary: "earlier",
    metadata: { keepID: "msg_1", boundary: "msg_1" },
  }
  const records = recordsOf([userMessage("msg_1", USER_TEXT), compaction], [])
  expect(records[1]).toEqual({ kind: "compaction", id: "c1", firstKeptEntryId: "msg_1" })
  expect(rawTokensSinceLastCompaction(records)).toBe(textTokens(USER_TEXT))
})

test("the observations kept in the cycle state come after the conversation, in the order they were recorded", () => {
  const kept = {
    kind: "observations" as const,
    id: "session/ses_1/observations/000001",
    data: {
      fromId: "msg_1",
      coversUpToId: "msg_1",
      observations: [{ id: "2026-11-26 15:04:00", content: "The user set a heading.", tokens: 6 }],
    },
  }
  const records = recordsOf([userMessage("msg_1", USER_TEXT)], [kept])
  expect(records.map((record) => record.id)).toEqual(["msg_1", "session/ses_1/observations/000001"])
  expect(ledgerOf(records).ranges).toEqual([
    { from: 0, to: 0, observations: [{ ...kept.data.observations[0], origin: "unverified" }] },
  ])
})

test("a text-only reply to the plugin's own notice keeps its text for the drain but adds no trigger tokens", () => {
  const notice: TranscriptMessage = {
    id: "msg_1",
    time: { created: CREATED },
    text: "Memory observer started: 1 chunk(s).",
    type: "synthetic",
    metadata: { "opencode-obsidian-memory": "notice" },
  }
  const ack: TranscriptMessage = {
    id: "msg_2",
    time: { created: CREATED },
    type: "assistant",
    agent: "build",
    model: MODEL,
    content: [{ type: "text", text: "ACK" }],
  }
  const records = recordsOf([notice, ack], [])
  expect(records.map((record) => record.kind)).toEqual(["other", "message"])
  expect(records[1]).toMatchObject({ id: "msg_2", role: "assistant", tokens: 0 })
  expect(observerTextPages(records, { fromId: "msg_2", coversUpToId: "msg_2" }, 100)[0]).toContain("ACK")
  expect(rawTokensSinceLastCompaction(records)).toBe(0)
})

test("a compaction with no kept entry still restarts the raw count after its cut", () => {
  const before = "Work done before the cut."
  const after = "Work done after the cut."
  const records = recordsOf(
    [
      userMessage("msg_1", before),
      { ...compactionBase("c1", "## Objective\n- Ship the ledger release."), metadata: {} },
      userMessage("msg_2", after),
    ],
    [],
  )
  expect(records.find((record) => record.kind === "compaction")).toEqual({
    kind: "compaction",
    id: "c1",
    firstKeptEntryId: null,
  })
  expect(rawTokensSinceLastCompaction(records)).toBe(textTokens(after))
})

test("the checkpoint material before the cut is not counted as raw conversation after it", () => {
  const summary = "## Objective\n- Ship the ledger release."
  const recent = "[User]: Keep the fork tessel-labs/ledger-fork.\n\n[Tool result]: bundle-kiwi-81.tgz"
  const after = "New work after the cut."
  const records = recordsOf(
    [{ ...compactionBase("c2", summary), metadata: { keepID: "msg_8", recent } }, userMessage("msg_9", after)],
    [],
  )
  expect(records.map((record) => record.kind)).toEqual(["branch-summary", "custom-message", "compaction", "message"])
  expect(rawTokensSinceLastCompaction(records)).toBe(textTokens(after))
})

test("an opaque native compaction is left to the host instead of being invented as history", () => {
  const native: TranscriptMessage = {
    id: "c3",
    time: { created: CREATED },
    type: "compaction",
    status: "completed",
    reason: "auto",
    summary: "",
    metadata: { keepID: "msg_1" },
    native: { messages: [{ role: "user", content: "opaque" }] },
  }
  const records = recordsOf([native, userMessage("msg_2", "Continue.")], [])
  expect(records.map((record) => record.kind)).toEqual(["other", "message"])
  expect(records[0]).toEqual({ kind: "other", id: "c3" })
})

test("a second compaction carries the older fact and the prior tail artifact and restriction, once, without turning the post-cut request into history", () => {
  const olderFact = "run-5518204937"
  const artifact = "bundle-kiwi-81.sig"
  const restriction = "never publish without the signed artifact"
  const postCutRequest = "Confirm the release now."
  const summary = `## Objective\n- Ship ${olderFact}.\n\n## Requirements\n- ${restriction}`
  const recent = `[User]: The artifact ${artifact} is the only one.\n\n[Assistant]: Understood.`
  const records = recordsOf(
    [
      { ...compactionBase("c2", summary), metadata: { keepID: "msg_9", recent } },
      userMessage("msg_10", postCutRequest),
    ],
    [],
  )

  const summaryRecord = records[0]
  const recentRecord = records[1]
  if (summaryRecord?.kind !== "branch-summary") throw new Error("the previous summary is not historical material")
  if (recentRecord?.kind !== "custom-message") throw new Error("the previous tail is not historical material")

  expect(summaryRecord).toMatchObject({ id: "c2:summary", text: summary })
  expect(recentRecord).toMatchObject({ id: "c2:recent", customType: "recent-context", text: recent })
  expect(records.filter((record) => record.kind === "branch-summary")).toHaveLength(1)
  expect(records.filter((record) => record.kind === "custom-message")).toHaveLength(1)
  expect(`${summaryRecord.text}\n${recentRecord.text}`).toContain(olderFact)
  expect(`${summaryRecord.text}\n${recentRecord.text}`).toContain(artifact)
  expect(`${summaryRecord.text}\n${recentRecord.text}`).toContain(restriction)
  expect(`${summaryRecord.text}\n${recentRecord.text}`).not.toContain(postCutRequest)
  expect(records.at(-1)).toMatchObject({
    kind: "message",
    id: "msg_10",
    role: "user",
    parts: [{ kind: "text", text: postCutRequest }],
  })
})
