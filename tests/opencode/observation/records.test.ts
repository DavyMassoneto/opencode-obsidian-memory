import { expect, test } from "vitest"

import type { TranscriptMessage } from "#src/opencode"
import { recordsOf } from "#src/opencode"
import { localTimestamp, observerTextPages, planObserverChunks, textTokens } from "#src/services"
import { chunkPlan } from "#test-helpers"

const CREATED = Date.UTC(2026, 10, 26, 15, 4, 5)
const USER_TEXT = "In this project, always use the heading quill-delta-8157 for our recurring conversion reports."
const ASSISTANT_TEXT = "Understood: the reports use that heading."
const TOOL_RESULT = "Saved in Global: deployment/Deploy on Fridays.md"
const NOTE_PATH = "deployment/Deploy on Fridays.md"
const CALL_INPUT = { scope: "global", statement: "Deploy on Fridays" }
const CALL_TEXT = `memory_add(${JSON.stringify(CALL_INPUT)})`
const MODEL = { providerID: "omniroute", id: "cc/claude-haiku-5-5" }

function userMessage(id: string, text: string): TranscriptMessage {
  return { id, time: { created: CREATED }, text, type: "user" }
}

function syntheticMessage(id: string, text: string): TranscriptMessage {
  return { id, time: { created: CREATED }, text, type: "synthetic" }
}

function assistantMessage(id: string, text: string): TranscriptMessage {
  return {
    id,
    time: { created: CREATED },
    type: "assistant",
    agent: "build",
    model: MODEL,
    content: [{ type: "text", text }],
  }
}

function ownedNotice(id: string, text: string): TranscriptMessage {
  return { id, time: { created: CREATED }, text, type: "synthetic", metadata: { "opencode-obsidian-memory": "notice" } }
}

function compactionBase(id: string, summary: string): TranscriptMessage {
  return { id, time: { created: CREATED }, type: "compaction", status: "completed", reason: "manual", summary }
}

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
  expect(recordsOf([userMessage("msg_1", "Remember the heading."), message], []).slice(1)).toMatchObject([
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
  expect(records.map((record) => record.id)).toEqual(["msg_1", "msg_3", "msg_3#call_2"])
  expect(records.at(-1)).toMatchObject({
    id: "msg_3#call_2",
    role: "toolResult",
    toolName: "memory_add",
    tokens: textTokens("Not saved."),
    parts: [{ kind: "text", text: "Not saved." }],
    saved: null,
  })
})

test("a synthetic report is historical material, while the plugin's own marked notice is not, and neither demotes the assistant after it", () => {
  const report: TranscriptMessage = {
    id: "msg_11",
    time: { created: CREATED },
    text: "Background shell finished: bundle-kiwi-81.tgz was built.",
    type: "synthetic",
  }
  const reportRecords = recordsOf(
    [userMessage("msg_1", "Build the bundle."), report, assistantMessage("msg_12", "The bundle is ready.")],
    [],
  )
  expect(reportRecords.map((record) => record.kind)).toEqual(["message", "custom-message", "message"])
  expect(reportRecords[1]).toMatchObject({
    id: "msg_11",
    customType: "synthetic",
    text: "Background shell finished: bundle-kiwi-81.tgz was built.",
  })
  expect(reportRecords[2]).toMatchObject({
    id: "msg_12",
    role: "assistant",
    tokens: textTokens("The bundle is ready."),
  })

  const ownRecords = recordsOf(
    [
      userMessage("msg_1", USER_TEXT),
      ownedNotice("msg_13", "Memory observer started: 1 chunk(s)."),
      assistantMessage("msg_14", "Continuing the work."),
    ],
    [],
  )
  expect(ownRecords.map((record) => record.kind)).toEqual(["message", "other", "message"])
  expect(ownRecords[1]).toEqual({ kind: "other", id: "msg_13" })
  expect(ownRecords[2]).toMatchObject({ id: "msg_14", role: "assistant" })
})

test("a leading compaction exposes its checkpoint, marks a null cut, and does not reproject when the raws are present", () => {
  const summary = "## Objective\n- Ship the ledger release."
  const recent = "[User]: Keep the fork.\n\n[Tool result]: bundle-kiwi-81.tgz"
  const leading = recordsOf([{ ...compactionBase("c1", summary), metadata: { keepID: "msg_9", recent } }], [])
  expect(leading.map((record) => record.kind)).toEqual(["branch-summary", "custom-message", "compaction"])
  expect(leading[0]).toMatchObject({ id: "c1:summary", tokens: 0, text: summary })
  expect(leading[1]).toMatchObject({ id: "c1:recent", customType: "recent-context", tokens: 0, text: recent })
  expect(leading[2]).toEqual({ kind: "compaction", id: "c1", firstKeptEntryId: "msg_9" })

  const noCut = "## Objective\n- Ship it."
  const nullCut = recordsOf([{ ...compactionBase("c2", noCut), metadata: {} }], [])
  expect(nullCut[0]).toMatchObject({ id: "c2:summary", text: noCut })
  expect(nullCut[1]).toEqual({ kind: "compaction", id: "c2", firstKeptEntryId: null })

  const rawCompaction = { ...compactionBase("c4", noCut), metadata: { keepID: "msg_1", recent: "kept" } }
  const withRaws = recordsOf([userMessage("msg_1", USER_TEXT), rawCompaction], [])
  expect(withRaws.filter((record) => record.kind === "branch-summary" || record.kind === "custom-message")).toEqual([])
  expect(withRaws.at(-1)).toEqual({ kind: "compaction", id: "c4", firstKeptEntryId: "msg_1" })
})

test("assistant work after a leading checkpoint or an external synthetic is real material, never a user request", () => {
  const checkpoint = { ...compactionBase("c1", "## Objective\n- Resume the release."), metadata: { keepID: "m0" } }
  const afterCheckpoint = recordsOf([checkpoint, assistantMessage("msg_a", "Continuing the release.")], [])
  expect(afterCheckpoint.map((record) => record.id)).toEqual(["c1:summary", "c1", "msg_a"])
  expect(afterCheckpoint.at(-1)).toMatchObject({ kind: "message", id: "msg_a", role: "assistant" })

  const afterReport = recordsOf([syntheticMessage("msg_b", "Background report."), assistantMessage("msg_c", "ACK")], [])
  expect(afterReport.map((record) => record.kind)).toEqual(["custom-message", "message"])
  expect(afterReport.at(-1)).toMatchObject({ kind: "message", id: "msg_c", role: "assistant" })
})

test("a long checkpoint alone plans no chunk, but a drain includes it with both facts", () => {
  const summary = `## Objective\n- ${"ledger ".repeat(80)}`
  const recent = `[User]: ${"run-5518204937 ".repeat(40)}`
  const records = recordsOf(
    [{ ...compactionBase("c1", summary), metadata: { keepID: "m0", recent } }, userMessage("m1", "few")],
    [],
  )
  expect(planObserverChunks(chunkPlan(records, {}))).toEqual([])
  const drain = planObserverChunks(chunkPlan(records, { until: "m1" }))[0]
  if (!drain) throw new Error("the drain planned no chunk")
  const page = observerTextPages(records, drain, 100_000).join("\n")
  expect(page).toContain("ledger")
  expect(page).toContain("run-5518204937")
  expect(page).toContain("c1:summary")
  expect(page).toContain("c1:recent")
})
