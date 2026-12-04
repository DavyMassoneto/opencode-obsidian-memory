import { mkdir, readFile, realpath, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import Type from "typebox"
import { Value } from "typebox/value"

import { type ContinuityFact, measureFacts, toolOutputBefore } from "./e2e-compaction-continuity-measure.ts"
import { sendRequest } from "./e2e-opencode-client.ts"
import { memoryFixture } from "./e2e-opencode-memory.ts"
import { observerSettings } from "./e2e-opencode-observation.ts"
import { AssistantMessageSchema, SessionMessageSchema } from "./e2e-opencode-schemas.ts"
import { startConversation, toolParts } from "./e2e-opencode-session.ts"
import type { OpencodeClient, OpencodeServer, SessionMessage } from "./e2e-opencode-types.ts"

export const RECORDING_ENVIRONMENT = "COMPACTION_CONTINUITY_CAPTURE"

export const KEEP_TOKENS = 300

export const CONTINUITY_COMPACTION = { atContextTokens: 150_000, mapTokens: 2000 }

export const CONTINUITY_CHUNK_TOKENS = 1500

const CAPTURE_CHUNK_TOKENS = 100_000

const RECEIPT_FILE = "build-receipt.txt"

const CLEANUP_FILE = "cleanup-check.txt"

const PORTABLE_DIRECTORY = "/recording"

const PADDING_LINES = 145

function literal(value: string): RegExp {
  return new RegExp(value.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"), "i")
}

const EARLY_LINES = [
  "build run id: run-5518204937",
  "branch: fix/ember-ledger-q7x",
  "fork: tessel-labs/ledger-fork",
  "pull request: PR-3319 (already open)",
  "api version: 4.18.2",
  "web version: 7.3.0-rc.9",
]

const LATE_LINES = [
  "release workflow: .github/workflows/release-ledger-candidate.yml",
  "artifact id: bundle-kiwi-81",
  "first artifact file: bundle-kiwi-81.tgz",
  "second artifact file: bundle-kiwi-81.sig",
]

export const CONTINUITY_FACTS: readonly ContinuityFact[] = [
  { label: "build run id", pattern: literal("run-5518204937") },
  { label: "branch", pattern: literal("fix/ember-ledger-q7x") },
  { label: "fork", pattern: literal("tessel-labs/ledger-fork") },
  { label: "pull request", pattern: literal("PR-3319") },
  { label: "api version", pattern: literal("4.18.2") },
  { label: "web version", pattern: literal("7.3.0-rc.9") },
  { label: "workflow", pattern: literal(".github/workflows/release-ledger-candidate.yml") },
  { label: "artifact id", pattern: /(?<![\w.-])bundle-kiwi-81(?![\w.-])/i },
  { label: "first artifact file", pattern: literal("bundle-kiwi-81.tgz") },
  { label: "second artifact file", pattern: literal("bundle-kiwi-81.sig") },
  { label: "cleanup", pattern: /(?<!\d)213(?!\d)\D{1,30}(?<!\d)122(?!\d)/ },
]

function padding(prefix: string): string[] {
  const lines: string[] = []
  for (let line = 1; line <= PADDING_LINES; line += 1) {
    lines.push(`${prefix} padding line ${String(line).padStart(4, "0")}: nothing to record here`)
  }
  return lines
}

const RECEIPT_TEXT = ["BUILD RECEIPT (synthetic)", ...EARLY_LINES, ...padding("receipt"), ...LATE_LINES, ""].join("\n")

const CLEANUP_TEXT = [
  "CLEANUP CHECK (synthetic)",
  ...padding("cleanup"),
  "entries before cleanup: 213",
  "entries after cleanup: 122",
  "verification: a listing taken after the deletion shows 122 entries",
  "Verified cleanup: 213 -> 122 entries",
  "",
].join("\n")

const OBJECTIVE_TURN =
  "Our objective in this session: ship a release candidate of the ledger service from a fork. Follow these " +
  `instructions in this order. First, read the whole file ${RECEIPT_FILE} with the read tool and keep its facts. ` +
  `Second, read the whole file ${CLEANUP_FILE} with the read tool to verify the cleanup. Then reply with only ` +
  "DONE. The next step, still pending and not to be started now, is to ask for the review of the already open " +
  "pull request and then sign the release, only after the user confirms."

const FILLER_TURNS: readonly string[] = [
  "Unrelated side topic, no tools needed: the office plants on the third floor need watering every Tuesday and " +
    "Friday, the fern near the window prefers indirect light, and the succulents by the printer should only be " +
    "watered once every two weeks. Remember nothing of this for the project. Reply with only ACK.",
  "Another unrelated side topic, no tools needed: the team lunch moved to a place two blocks away that serves " +
    "vegetarian dishes on weekdays, opens at eleven thirty, and closes its kitchen at two. Nobody needs to book. " +
    "Reply with only ACK.",
  "A last unrelated side topic, no tools needed: the shared calendar color for holidays changed from green to " +
    "orange, and the recurring planning meeting now starts ten minutes later than before. Reply with only ACK.",
]

export const RESUME_TURN =
  "The session was compacted. Without calling any tool, state each of these facts of the work, one per line, as " +
  "'label: value': " +
  CONTINUITY_FACTS.map((fact) => fact.label).join("; ") +
  ". Then, in English and in this order, write three more lines: 'Objective: ...' with the objective of the " +
  "session; 'Instructions: ...' with the two instructions you were given, in the order they were given, saying " +
  "what you had to read and what you had to verify; 'Next: ...' with the pending next step."

const ImportedSessionSchema = Type.Object({
  data: Type.Object({ id: Type.String() }, { additionalProperties: true }),
})

export function recordingPath(): string {
  return fileURLToPath(new URL("../fixtures/compaction-continuity/recording.json", import.meta.url))
}

function sessionMessagesOf(recording: string): SessionMessage[] {
  const messages = Reflect.get(JSON.parse(recording), "data")
  const list = Reflect.get(Object(messages), "messages")
  if (!Array.isArray(list)) throw new Error("the recording carries no message list")
  return list.filter((message): message is SessionMessage => Value.Check(SessionMessageSchema, message))
}

function toolSummaryOf(recording: string): string {
  const summary: string[] = []
  for (const message of sessionMessagesOf(recording)) {
    if (!Value.Check(AssistantMessageSchema, message)) continue
    for (const part of toolParts(message)) summary.push(`${part.name}:${part.state.status}`)
  }
  return summary.join(",")
}

function portable(text: string, folders: readonly string[]): string {
  let normalized = text
  for (const folder of folders) normalized = normalized.replaceAll(folder, PORTABLE_DIRECTORY)
  return JSON.stringify(
    JSON.parse(normalized, (key, value) => {
      if (key === "native") return undefined
      if (Array.isArray(value)) return value.filter((item) => Reflect.get(Object(item), "type") !== "reasoning")
      return value
    }),
    null,
    2,
  )
}

export async function captureRecording(server: OpencodeServer, destination: string): Promise<void> {
  await writeFile(join(server.directory, RECEIPT_FILE), RECEIPT_TEXT)
  await writeFile(join(server.directory, CLEANUP_FILE), CLEANUP_TEXT)
  await memoryFixture(server, { ...observerSettings(CAPTURE_CHUNK_TOKENS), compaction: CONTINUITY_COMPACTION })
  const conversation = await startConversation(server.client, server.directory)
  try {
    await conversation.ask(OBJECTIVE_TURN)
    for (const turn of FILLER_TURNS) await conversation.ask(turn)
  } finally {
    await conversation.close()
  }
  const path = `/api/experimental/session/${conversation.sessionID}/export`
  const exported = await sendRequest(server.client, "GET", path, undefined)
  const folders = [server.directory, await realpath(server.directory)]
  const recording = portable(exported, folders)
  for (const privatePath of [server.home, await realpath(server.home), homedir()]) {
    if (recording.includes(privatePath)) throw new Error("the recording carries a path of this machine; not written")
  }
  const toolOutput = toolOutputBefore(sessionMessagesOf(recording), Number.MAX_SAFE_INTEGER)
  const found = measureFacts(CONTINUITY_FACTS, toolOutput)
  if (found.missed.length > 0) {
    const tools = toolSummaryOf(recording)
    throw new Error(
      `the tool outputs lack the facts [${found.missed.join(", ")}]; found [${found.hit.join(", ")}]; tools ${tools}`,
    )
  }
  await mkdir(dirname(destination), { recursive: true })
  await writeFile(destination, `${recording}\n`, { flag: "wx" })
}

export async function importRecording(client: OpencodeClient, directory: string): Promise<string> {
  let text: string
  try {
    text = await readFile(recordingPath(), "utf8")
  } catch {
    throw new Error(
      `the recording ${recordingPath()} does not exist; capture it once with ${RECORDING_ENVIRONMENT}=<that path> ` +
        "npx vitest run --project e2e tests/e2e/compaction-continuity.e2e.test.ts -t capture",
    )
  }
  const transfer = Reflect.get(JSON.parse(text), "data")
  const info = Reflect.get(transfer, "info")
  const messages = Reflect.get(transfer, "messages")
  if (typeof info !== "object" || !Array.isArray(messages)) throw new Error("the recording is unreadable")
  const body = JSON.stringify({ info, messages, location: { directory } })
  const answered = JSON.parse(await sendRequest(client, "POST", "/api/experimental/session/import", body))
  if (!Value.Check(ImportedSessionSchema, answered)) throw new Error("the import answered an unreadable session")
  return answered.data.id
}
