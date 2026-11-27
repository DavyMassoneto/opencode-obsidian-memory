import { expect, test } from "vitest"

import type { TranscriptMessage } from "#src/opencode"
import { recordsOf } from "#src/opencode"
import { localTimestamp, observerChunkText, textTokens } from "#src/services"

const CREATED = Date.UTC(2026, 10, 26, 15, 4, 5)
const USER_TEXT = "In this project, always use the heading quill-delta-8157 for our recurring conversion reports."
const ASSISTANT_TEXT = "Understood: the reports use that heading."
const TOOL_RESULT = "Saved in Global: deployment/Deploy on Fridays.md"
const NOTE_PATH = "deployment/Deploy on Fridays.md"
const CALL_INPUT = { scope: "global", statement: "Deploy on Fridays" }
const CALL_TEXT = `memory_add(${JSON.stringify(CALL_INPUT)})`
const MODEL = { providerID: "omniroute", id: "cc/claude-haiku-5-5" }
const REPLY = { type: "text" as const, text: "Noted, the heading is set." }

function userMessage(id: string, text: string): TranscriptMessage {
  return { id, time: { created: CREATED }, text, type: "user" }
}

function syntheticMessage(id: string, text: string): TranscriptMessage {
  return { id, time: { created: CREATED }, text, type: "synthetic" }
}

test("a user message becomes a user record with its own text, time and tokens", () => {
  const records = recordsOf([userMessage("msg_1", USER_TEXT)], [])
  expect(records).toEqual([
    {
      kind: "message",
      id: "msg_1",
      role: "user",
      toolName: null,
      localTime: localTimestamp(CREATED),
      tokens: textTokens(USER_TEXT),
      parts: [{ kind: "text", text: USER_TEXT }],
      saved: null,
    },
  ])
})

test("an assistant message keeps its text and tool call, leaves out its reasoning, and its saved note is a tool result record", () => {
  const message: TranscriptMessage = {
    id: "msg_2",
    time: { created: CREATED },
    type: "assistant",
    agent: "build",
    model: { providerID: "omniroute", id: "cc/claude-haiku-5-5" },
    content: [
      { type: "reasoning", text: "The user wants a note about the heading." },
      { type: "text", text: ASSISTANT_TEXT },
      {
        type: "tool",
        id: "call_1",
        name: "memory_add",
        state: {
          status: "completed",
          input: CALL_INPUT,
          content: [{ type: "text", text: TOOL_RESULT }],
          metadata: { vault: "global", path: NOTE_PATH },
        },
        time: { created: CREATED },
      },
    ],
  }
  expect(recordsOf([userMessage("msg_1", "Remember the heading."), message], []).slice(1)).toEqual([
    {
      kind: "message",
      id: "msg_2",
      role: "assistant",
      toolName: null,
      localTime: localTimestamp(CREATED),
      tokens: textTokens(`${ASSISTANT_TEXT}\n${CALL_TEXT}`),
      parts: [
        { kind: "omitted", text: "" },
        { kind: "text", text: ASSISTANT_TEXT },
        { kind: "toolCall", text: CALL_TEXT },
      ],
      saved: null,
    },
    {
      kind: "message",
      id: "msg_2#call_1",
      role: "toolResult",
      toolName: "memory_add",
      localTime: localTimestamp(CREATED),
      tokens: textTokens(TOOL_RESULT),
      parts: [{ kind: "text", text: TOOL_RESULT }],
      saved: { vault: "global", path: NOTE_PATH },
    },
  ])
})

test("a failed tool call is recorded as material that names no saved note", () => {
  const message: TranscriptMessage = {
    id: "msg_3",
    time: { created: CREATED },
    type: "assistant",
    agent: "build",
    model: { providerID: "omniroute", id: "cc/claude-haiku-5-5" },
    content: [
      {
        type: "tool",
        id: "call_2",
        name: "memory_add",
        state: { status: "error", input: CALL_INPUT, error: { type: "tool.execution", message: "Not saved." } },
        time: { created: CREATED },
      },
    ],
  }
  const records = recordsOf([userMessage("msg_1", "Remember the heading."), message], [])
  expect(records.map((record) => record.kind)).toEqual(["message", "message"])
  expect(records.at(-1)).toMatchObject({ role: "assistant", saved: null })
})

test("the observer sees who spoke, and the plugin's own notices are not conversation", () => {
  const records = recordsOf(
    [
      userMessage("msg_1", USER_TEXT),
      syntheticMessage("msg_4", "Notice: Memory observer started: 1 chunk(s)."),
      { id: "msg_7", time: { created: CREATED }, type: "assistant", agent: "build", model: MODEL, content: [REPLY] },
      { id: "msg_5", time: { created: CREATED }, type: "system", text: "Skills reloaded." },
      { id: "msg_6", time: { created: CREATED }, type: "idle", outcome: "succeeded" },
    ],
    [],
  )
  expect(records.map((record) => record.kind)).toEqual(["message", "other", "other", "other", "other"])
  expect(records.map((record) => record.id)).toEqual(["msg_1", "msg_4", "msg_7", "msg_5", "msg_6"])
  const minute = localTimestamp(CREATED).replace("T", " ").slice(0, 16)
  const text = observerChunkText(records, { fromId: "msg_1", coversUpToId: "msg_1" }, 10_000)
  expect(text).toBe(`[Source entry id: msg_1]\n[User @ ${minute}]: ${USER_TEXT}`)
})

test("a shell command the assistant ran reaches the observer with its output", () => {
  const shell: TranscriptMessage = {
    id: "msg_8",
    time: { created: CREATED },
    type: "shell",
    shellID: "shell_1",
    command: "npm test",
    status: "exited",
    exit: 0,
    output: { output: "12 tests passed", cursor: 16, size: 16, truncated: false },
  }
  const records = recordsOf([userMessage("msg_1", USER_TEXT), shell], [])
  expect(records[1]).toMatchObject({ kind: "message", role: "bashExecution", toolName: null })
  expect(records[1]).toEqual({
    kind: "message",
    id: "msg_8",
    role: "bashExecution",
    toolName: null,
    localTime: localTimestamp(CREATED),
    tokens: textTokens("npm test\n12 tests passed"),
    parts: [
      { kind: "text", text: "npm test" },
      { kind: "text", text: "12 tests passed" },
    ],
    saved: null,
  })
})
