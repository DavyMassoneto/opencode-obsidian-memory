import { Schema } from "effect"

import { MEMORY_ADD_TOOL_NAME, MemoryAddInput, SavedNoteSchema } from "#src/opencode/memory-add"
import { MEMORY_NOTICE_METADATA_KEY, MEMORY_NOTICE_METADATA_VALUE } from "#src/opencode/ui/constants"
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

function isOwnNotice(message: TranscriptMessage): boolean {
  return message.type === "synthetic" && message.metadata?.[MEMORY_NOTICE_METADATA_KEY] === MEMORY_NOTICE_METADATA_VALUE
}

function syntheticRecord(message: TranscriptMessage): SessionRecord {
  if (message.type !== "synthetic") return otherRecord(message.id)
  return {
    kind: "custom-message",
    id: message.id,
    customType: "synthetic",
    localTime: localTimestamp(message.time.created),
    tokens: textTokens(message.text),
    text: message.text,
  }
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
    const id = `${message.id}#${part.id}`
    if (part.state.status === "error") {
      const parts: RecordPart[] = [{ kind: "text", text: part.state.error.message }]
      records.push(messageRecord(id, "toolResult", part.name, localTime, parts, null))
      continue
    }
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
    records.push(messageRecord(id, "toolResult", part.name, localTime, parts, saved))
  }
  return records
}

function assistantRecords(message: TranscriptMessage, triggerTokens?: number): SessionRecord[] {
  if (message.type !== "assistant") return []
  const localTime = localTimestamp(message.time.created)
  const parts = assistantParts(message)
  const own = messageRecord(message.id, "assistant", null, localTime, parts, null)
  if (typeof triggerTokens === "number") own.tokens = triggerTokens
  return [own, ...toolRecords(message, localTime), ...codeModeRecords(message, localTime)]
}

function hasOnlyText(message: TranscriptMessage): boolean {
  if (message.type !== "assistant") return false
  return !message.content.some((part) => part.type === "tool")
}

function checkpointRecords(message: TranscriptMessage): SessionRecord[] {
  if (message.type !== "compaction") return []
  if (message.status !== "completed") return []
  if (message.native) return []
  const localTime = localTimestamp(message.time.created)
  const records: SessionRecord[] = []
  if (message.summary.length > 0) {
    records.push({
      kind: "branch-summary",
      id: `${message.id}:summary`,
      localTime,
      tokens: 0,
      text: message.summary,
    })
  }
  const recent = message.metadata?.recent
  if (typeof recent === "string" && recent.length > 0) {
    records.push({
      kind: "custom-message",
      id: `${message.id}:recent`,
      customType: "recent-context",
      localTime,
      tokens: 0,
      text: recent,
    })
  }
  return records
}

function compactionRecordOf(message: TranscriptMessage): SessionRecord | null {
  if (message.type !== "compaction") return null
  if (message.status !== "completed") return null
  if (message.native) return otherRecord(message.id)
  const keepID = message.metadata?.keepID
  if (typeof keepID !== "string") return { kind: "compaction", id: message.id, firstKeptEntryId: null }
  return { kind: "compaction", id: message.id, firstKeptEntryId: keepID }
}

function otherRecords(message: TranscriptMessage): SessionRecord[] {
  const compaction = compactionRecordOf(message)
  if (compaction) return [compaction]
  if (message.type === "shell") return shellRecords(message)
  return [otherRecord(message.id)]
}

function leadingCompactionRecords(message: TranscriptMessage, index: number): SessionRecord[] | null {
  if (index !== 0) return null
  if (message.type !== "compaction") return null
  const records = checkpointRecords(message)
  const compaction = compactionRecordOf(message)
  if (compaction) records.push(compaction)
  else records.push(otherRecord(message.id))
  return records
}

export function recordsOf(messages: readonly TranscriptMessage[], kept: readonly SessionRecord[]): SessionRecord[] {
  const records: SessionRecord[] = []
  let afterOwnNotice = false
  for (const [index, message] of messages.entries()) {
    const followsOwnNotice = afterOwnNotice
    afterOwnNotice = false
    if (message.type === "user") {
      records.push(...userRecords(message))
      continue
    }
    if (message.type === "synthetic") {
      if (isOwnNotice(message)) {
        records.push(otherRecord(message.id))
        afterOwnNotice = true
      } else records.push(syntheticRecord(message))
      continue
    }
    if (message.type === "assistant") {
      if (followsOwnNotice && hasOnlyText(message)) records.push(...assistantRecords(message, 0))
      else records.push(...assistantRecords(message))
      continue
    }
    const leading = leadingCompactionRecords(message, index)
    if (leading) {
      records.push(...leading)
      continue
    }
    records.push(...otherRecords(message))
  }
  return [...records, ...kept]
}
