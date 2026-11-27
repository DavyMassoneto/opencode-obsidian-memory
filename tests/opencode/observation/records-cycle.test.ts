import { expect, test } from "vitest"

import type { TranscriptMessage } from "#src/opencode"
import { recordsOf } from "#src/opencode"
import { ledgerOf, localTimestamp, rawTokensSinceLastCompaction, textTokens } from "#src/services"

const CREATED = Date.UTC(2026, 10, 26, 15, 4, 5)
const USER_TEXT = "In this project, always use the heading quill-delta-8157 for our recurring conversion reports."
const TOOL_RESULT = "Saved in Global: deployment/Deploy on Fridays.md"
const NOTE_PATH = "deployment/Deploy on Fridays.md"
const CALL_INPUT = { scope: "global", statement: "Deploy on Fridays" }
const MODEL = { providerID: "omniroute", id: "cc/claude-haiku-5-5" }

function userMessage(id: string, text: string): TranscriptMessage {
  return { id, time: { created: CREATED }, text, type: "user" }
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
