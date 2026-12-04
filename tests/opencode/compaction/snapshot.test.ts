import type { SessionRequestMessage } from "@opencode/plugin/promise/session"
import { expect, test } from "vitest"

import type { TranscriptMessage } from "#src/opencode"
import { MEMORY_NOTICE_METADATA_KEY, MEMORY_NOTICE_METADATA_VALUE, snapshotMatches } from "#src/opencode"

const CREATED = Date.UTC(2026, 10, 26, 15, 4, 5)
const MODEL = { providerID: "omniroute", id: "cc/claude-haiku-5-5" }

function snapshotUser(id: string, text: string): SessionRequestMessage {
  return { id, role: "user", content: [{ type: "text", text }] }
}

function snapshotAssistant(id: string, callId: string, path: string): SessionRequestMessage {
  return {
    id,
    role: "assistant",
    content: [{ type: "tool-call", id: callId, name: "read", input: { path } }],
  }
}

function snapshotAssistantText(id: string, text: string): SessionRequestMessage {
  return { id, role: "assistant", content: [{ type: "text", text }] }
}

function snapshotTool(callId: string, text: string): SessionRequestMessage {
  return {
    role: "tool",
    content: [{ type: "tool-result", id: callId, name: "read", result: { type: "text", value: text } }],
  }
}

function liveUser(id: string, text: string): TranscriptMessage {
  return { id, time: { created: CREATED }, text, type: "user" }
}

function liveAssistant(id: string, callId: string, text: string, path: string): TranscriptMessage {
  return {
    id,
    time: { created: CREATED },
    type: "assistant",
    agent: "build",
    model: MODEL,
    content: [
      {
        type: "tool",
        id: callId,
        name: "read",
        state: { status: "completed", input: { path }, content: [{ type: "text", text }] },
        time: { created: CREATED },
      },
    ],
  }
}

test("a tool result longer than the window truncation still matches the snapshot", () => {
  const output = "x".repeat(8_331)
  const snapshot = [snapshotUser("u1", "read it"), snapshotAssistant("a1", "c1", "a.md"), snapshotTool("c1", output)]
  const live = [liveUser("u1", "read it"), liveAssistant("a1", "c1", output, "a.md")]

  expect(snapshotMatches(snapshot, live)).toBe(true)
})

test("a user message whose text changed with the same id is not the same work", () => {
  const snapshot = [snapshotUser("u1", "wait for approval")]
  const live = [liveUser("u1", "publish now")]

  expect(snapshotMatches(snapshot, live)).toBe(false)
})

test("an external synthetic whose text changed with the same id is not the same work", () => {
  const snapshot = [snapshotUser("e1", "background shell finished")]
  const changed: TranscriptMessage = {
    id: "e1",
    time: { created: CREATED },
    type: "synthetic",
    text: "background shell failed",
  }

  expect(snapshotMatches(snapshot, [changed])).toBe(false)
})

test("a shell command and its output are compared", () => {
  const snapshot = [snapshotUser("s1", "npm test\n12 tests passed")]
  const shell: TranscriptMessage = {
    id: "s1",
    time: { created: CREATED },
    type: "shell",
    shellID: "sh1",
    command: "npm test",
    status: "exited",
    exit: 0,
    output: { output: "12 tests passed", cursor: 16, size: 16, truncated: false },
  }

  expect(snapshotMatches(snapshot, [shell])).toBe(true)
  expect(snapshotMatches(snapshot, [{ ...shell, command: "npm run build" }])).toBe(false)
})

test("a call whose arguments changed with the same call id is not the same work", () => {
  const snapshot = [snapshotUser("u1", "read it"), snapshotAssistant("a1", "c1", "a.md"), snapshotTool("c1", "done")]
  const live = [liveUser("u1", "read it"), liveAssistant("a1", "c1", "done", "b.md")]

  expect(snapshotMatches(snapshot, live)).toBe(false)
})

test("an assistant whose visible text changed is not the same work", () => {
  const snapshot = [snapshotUser("u1", "ship it"), snapshotAssistantText("a1", "preparing the build")]
  const live: TranscriptMessage = {
    id: "a1",
    time: { created: CREATED },
    type: "assistant",
    agent: "build",
    model: MODEL,
    content: [{ type: "text", text: "the build finished" }],
  }

  expect(snapshotMatches(snapshot, [liveUser("u1", "ship it"), live])).toBe(false)
})

test("a system transcript source is not part of the records and is refused", () => {
  const snapshot = [snapshotUser("s1", "skills reloaded")]
  const live: TranscriptMessage = { id: "s1", time: { created: CREATED }, type: "system", text: "skills reloaded" }

  expect(snapshotMatches(snapshot, [live])).toBe(false)
})

test("a tool that completed after the snapshot is not the same work", () => {
  const snapshot = [snapshotUser("u1", "read it"), snapshotAssistant("a1", "c1", "a.md")]
  const live = [liveUser("u1", "read it"), liveAssistant("a1", "c1", "done", "a.md")]

  expect(snapshotMatches(snapshot, live)).toBe(false)
})

test("a text checkpoint matches the compaction summary and recent it carries", () => {
  const snapshot = [
    snapshotUser("c1", "<conversation-checkpoint>\nThe work. Then:\nrecent line"),
    snapshotUser("u2", "go on"),
  ]
  const checkpoint: TranscriptMessage = {
    id: "c1",
    time: { created: CREATED },
    type: "compaction",
    status: "completed",
    reason: "manual",
    summary: "The work.",
    metadata: { recent: "recent line" },
  }

  expect(snapshotMatches(snapshot, [checkpoint, liveUser("u2", "go on")])).toBe(true)
})

test("a native checkpoint without readable text is refused", () => {
  const snapshot = [snapshotUser("c1", "<conversation-checkpoint>\nThe work.")]
  const checkpoint: TranscriptMessage = {
    id: "c1",
    time: { created: CREATED },
    type: "compaction",
    status: "completed",
    reason: "manual",
    summary: "The work.",
    native: { provider: "data" },
  }

  expect(snapshotMatches(snapshot, [checkpoint])).toBe(false)
})

test("the plugin's own notices are left out on both sides", () => {
  const snapshot = [snapshotUser("u1", "ship it"), snapshotUser("s1", "observer started")]
  const notice: TranscriptMessage = {
    id: "s1",
    time: { created: CREATED },
    type: "synthetic",
    text: "observer started",
    metadata: { [MEMORY_NOTICE_METADATA_KEY]: MEMORY_NOTICE_METADATA_VALUE },
  }

  expect(snapshotMatches(snapshot, [liveUser("u1", "ship it"), notice])).toBe(true)
})

test("work after the last visible snapshot entry is refused", () => {
  const snapshot = [snapshotUser("u1", "ship it")]
  const live = [liveUser("u1", "ship it"), liveUser("u2", "later")]

  expect(snapshotMatches(snapshot, live)).toBe(false)
})
