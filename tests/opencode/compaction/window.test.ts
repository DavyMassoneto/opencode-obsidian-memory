import { expect, test } from "vitest"

import type { TranscriptMessage } from "#src/opencode"
import { previousKeptRecentOf, windowEntriesOf } from "#src/opencode"

const CREATED = Date.UTC(2026, 10, 26, 15, 4, 5)
const MODEL = { providerID: "omniroute", id: "cc/claude-haiku-5-5" }

function user(id: string, text: string): TranscriptMessage {
  return { id, time: { created: CREATED }, text, type: "user" }
}

test("a user message and an assistant reply become the lines OpenCode keeps verbatim", () => {
  const reply: TranscriptMessage = {
    id: "a1",
    time: { created: CREATED },
    type: "assistant",
    agent: "build",
    model: MODEL,
    content: [{ type: "text", text: "shipped" }],
  }
  const entries = windowEntriesOf([user("u1", "ship it"), reply])
  expect(entries).toEqual([
    { id: "u1", isUser: true, text: "[User]: ship it" },
    { id: "a1", isUser: false, text: "[Assistant]: shipped" },
  ])
})

test("an assistant tool call carries its result and its error, and its reasoning stays out", () => {
  const reply: TranscriptMessage = {
    id: "a1",
    time: { created: CREATED },
    type: "assistant",
    agent: "build",
    model: MODEL,
    content: [
      { type: "reasoning", text: "thinking" },
      {
        type: "tool",
        id: "c1",
        name: "bash",
        state: { status: "completed", input: { command: "ls" }, content: [{ type: "text", text: "a.txt" }] },
        time: { created: CREATED },
      },
      {
        type: "tool",
        id: "c2",
        name: "read",
        state: { status: "error", input: { path: "x" }, error: { type: "tool", message: "no such file" } },
        time: { created: CREATED },
      },
    ],
  }
  const entries = windowEntriesOf([user("u1", "run it"), reply])
  expect(entries[1]?.text).toBe(
    '[Assistant tool call]: bash({"command":"ls"})\n[Tool result]: a.txt\n[Assistant tool call]: read({"path":"x"})\n[Tool error]: no such file',
  )
})

test("a tool output longer than OpenCode keeps is cut and marked", () => {
  const long = "x".repeat(1_300)
  const reply: TranscriptMessage = {
    id: "a1",
    time: { created: CREATED },
    type: "assistant",
    agent: "build",
    model: MODEL,
    content: [
      {
        type: "tool",
        id: "c1",
        name: "bash",
        state: { status: "completed", input: { command: "cat" }, content: [{ type: "text", text: long }] },
        time: { created: CREATED },
      },
    ],
  }
  const entries = windowEntriesOf([user("u1", "run it"), reply])
  expect(entries[1]?.text.endsWith(`${"x".repeat(1_250)}\n[truncated]`)).toBe(true)
})

test("a shell command becomes a line with its output, and a background one is left out", () => {
  const entries = windowEntriesOf([
    user("u1", "test it"),
    {
      id: "s1",
      time: { created: CREATED },
      type: "shell",
      shellID: "sh1",
      command: "npm test",
      status: "exited",
      exit: 0,
      output: { output: "12 tests passed", cursor: 16, size: 16, truncated: false },
    },
    {
      id: "s2",
      time: { created: CREATED },
      type: "shell",
      shellID: "sh2",
      command: "npm run dev",
      status: "running",
      metadata: { background: true },
    },
  ])
  expect(entries.map((entry) => entry.id)).toEqual(["u1", "s1"])
  expect(entries[1]?.text).toBe("[Shell]: npm test\n12 tests passed")
})

test("the plugin's notices and instruction updates are conversation lines, and the rest of the transcript is not", () => {
  const entries = windowEntriesOf([
    {
      id: "c1",
      time: { created: CREATED },
      type: "compaction",
      status: "completed",
      reason: "manual",
      summary: "earlier",
      metadata: { keepID: "u1" },
    },
    { id: "s1", time: { created: CREATED }, type: "synthetic", text: "Memory observer started: 1 chunk(s)." },
    user("u1", "go on"),
    { id: "i1", time: { created: CREATED }, type: "idle", outcome: "succeeded" },
    { id: "m1", time: { created: CREATED }, type: "system", text: "Skills reloaded." },
  ])
  expect(entries).toEqual([
    { id: "s1", isUser: false, text: "[Synthetic context]: Memory observer started: 1 chunk(s)." },
    { id: "u1", isUser: true, text: "[User]: go on" },
  ])
})

test("a previous summary that kept recent text is recognised, and one without it is not", () => {
  const kept: TranscriptMessage = {
    id: "c1",
    time: { created: CREATED },
    type: "compaction",
    status: "completed",
    reason: "manual",
    summary: "earlier",
    metadata: { keepID: "u1", recent: "[User]: go on" },
  }
  const bare: TranscriptMessage = { ...kept, metadata: { keepID: "u1" } }
  expect(previousKeptRecentOf([kept, user("u1", "go on")])).toBe(true)
  expect(previousKeptRecentOf([bare, user("u1", "go on")])).toBe(false)
  expect(previousKeptRecentOf([user("u1", "go on")])).toBe(false)
})
