import { Schema } from "effect"

import { MEMORY_ADD_TOOL_NAME, MemoryAddInput, SavedNoteSchema } from "#src/opencode/memory-add"
import type { MessageRecord, RecordPart, SavedNote, SessionRecord } from "#src/usecases"
import { displayNotePath, localTimestamp, textTokens } from "#src/usecases"
import { ExecutedCallsSchema } from "./schemas.ts"
import type { TranscriptMessage } from "./types.ts"

function bodyTokens(parts: RecordPart[]): number {
  const texts: string[] = []
  for (const part of parts) {
    if (part.text.length > 0) texts.push(part.text)
  }
  return textTokens(texts.join("\n"))
}

function messageRecord(
  id: string,
  role: MessageRecord["role"],
  toolName: string | null,
  localTime: string,
  parts: RecordPart[],
  saved: SavedNote | null,
): MessageRecord {
  return { kind: "message", id, role, toolName, localTime, tokens: bodyTokens(parts), parts, saved }
}

function otherRecord(id: string): SessionRecord {
  return { kind: "other", id }
}

function userRecords(message: TranscriptMessage): SessionRecord[] {
  if (message.type !== "user") return []
  const parts: RecordPart[] = [{ kind: "text", text: message.text }]
  return [messageRecord(message.id, "user", null, localTimestamp(message.time.created), parts, null)]
}

function shellRecords(message: TranscriptMessage): SessionRecord[] {
  if (message.type !== "shell") return []
  const parts: RecordPart[] = [{ kind: "text", text: message.command }]
  if (message.output) parts.push({ kind: "text", text: message.output.output })
  return [messageRecord(message.id, "bashExecution", null, localTimestamp(message.time.created), parts, null)]
}

function assistantParts(message: TranscriptMessage): RecordPart[] {
  if (message.type !== "assistant") return []
  return message.content.map((part): RecordPart => {
    if (part.type === "text") return { kind: "text", text: part.text }
    if (part.type === "tool") return { kind: "toolCall", text: `${part.name}(${JSON.stringify(part.state.input)})` }
    return { kind: "omitted", text: "" }
  })
}

function codeModeRecords(message: TranscriptMessage, localTime: string): SessionRecord[] {
  if (message.type !== "assistant") return []
  const records: SessionRecord[] = []
  for (const part of message.content) {
    if (part.type !== "tool") continue
    if (part.state.status !== "completed") continue
    if (!Schema.is(ExecutedCallsSchema)(part.state.metadata)) continue
    const found = part.state.metadata.toolCalls.flatMap((call, index): SessionRecord[] => {
      if (call.tool !== MEMORY_ADD_TOOL_NAME) return []
      if (call.status !== "completed") return []
      if (!Schema.is(MemoryAddInput)(call.input)) return []
      const note = { vault: call.input.scope, path: displayNotePath(call.input.folder, call.input.statement) }
      const id = `${message.id}#${part.id}#${index}`
      return [messageRecord(id, "toolResult", MEMORY_ADD_TOOL_NAME, localTime, [], note)]
    })
    records.push(...found)
  }
  return records
}

function toolRecords(message: TranscriptMessage, localTime: string): SessionRecord[] {
  if (message.type !== "assistant") return []
  const records: SessionRecord[] = []
  for (const part of message.content) {
    if (part.type !== "tool") continue
    if (part.state.status !== "completed") continue
    const parts = part.state.content.map((content): RecordPart => {
      if (content.type === "text") return { kind: "text", text: content.text }
      return { kind: "omitted", text: "" }
    })
    const metadata = part.state.metadata
    let saved: SavedNote | null = null
    if (part.name === MEMORY_ADD_TOOL_NAME && Schema.is(SavedNoteSchema)(metadata)) {
      saved = { vault: metadata.vault, path: metadata.path }
    }
    records.push(messageRecord(`${message.id}#${part.id}`, "toolResult", part.name, localTime, parts, saved))
  }
  return records
}

function assistantRecords(message: TranscriptMessage): SessionRecord[] {
  if (message.type !== "assistant") return []
  const localTime = localTimestamp(message.time.created)
  const parts = assistantParts(message)
  const own = messageRecord(message.id, "assistant", null, localTime, parts, null)
  return [own, ...toolRecords(message, localTime), ...codeModeRecords(message, localTime)]
}

function compactionRecordOf(message: TranscriptMessage): SessionRecord | null {
  if (message.type !== "compaction") return null
  if (message.status !== "completed") return null
  const keepID = message.metadata?.keepID
  if (typeof keepID !== "string") return null
  return { kind: "compaction", id: message.id, firstKeptEntryId: keepID }
}

function otherRecords(message: TranscriptMessage): SessionRecord[] {
  const compaction = compactionRecordOf(message)
  if (compaction) return [compaction]
  if (message.type === "shell") return shellRecords(message)
  return [otherRecord(message.id)]
}

export function recordsOf(messages: readonly TranscriptMessage[], kept: readonly SessionRecord[]): SessionRecord[] {
  const records: SessionRecord[] = []
  let answeredTheUser = false
  for (const message of messages) {
    if (message.type === "user") {
      answeredTheUser = true
      records.push(...userRecords(message))
      continue
    }
    if (message.type === "synthetic") {
      answeredTheUser = false
      records.push(otherRecord(message.id))
      continue
    }
    if (message.type === "assistant") {
      if (answeredTheUser) records.push(...assistantRecords(message))
      else records.push(otherRecord(message.id))
      continue
    }
    records.push(...otherRecords(message))
  }
  return [...records, ...kept]
}
