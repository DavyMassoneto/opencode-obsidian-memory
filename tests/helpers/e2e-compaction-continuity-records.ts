import { Value } from "typebox/value"

import { AssistantMessageSchema, ToolPartSchema } from "./e2e-opencode-schemas.ts"
import type { SessionMessage } from "./e2e-opencode-types.ts"

interface SourceRecord {
  readonly id: string
  readonly messageId: string
  readonly kind: "user" | "assistant" | "toolResult" | "shell" | "synthetic"
}

const OWN_NOTICE_KEY = "opencode-obsidian-memory"

const OWN_NOTICE_VALUE = "notice"

function isOwnNotice(message: SessionMessage): boolean {
  const metadata = Reflect.get(message, "metadata")
  if (!metadata) return false
  if (typeof metadata !== "object") return false
  return Reflect.get(metadata, OWN_NOTICE_KEY) === OWN_NOTICE_VALUE
}

function hasText(message: SessionMessage, field: string): boolean {
  const value = Reflect.get(message, field)
  return typeof value === "string" && value.length > 0
}

function assistantRecords(message: SessionMessage): SourceRecord[] {
  if (!Value.Check(AssistantMessageSchema, message)) return []
  const records: SourceRecord[] = [{ id: message.id, messageId: message.id, kind: "assistant" }]
  for (const part of message.content) {
    if (!Value.Check(ToolPartSchema, part)) continue
    if (part.state.status !== "completed" && part.state.status !== "error") continue
    records.push({ id: `${message.id}#${part.id}`, messageId: message.id, kind: "toolResult" })
  }
  return records
}

function recordsOfMessage(message: SessionMessage): SourceRecord[] {
  if (message.type === "user") return [{ id: message.id, messageId: message.id, kind: "user" }]
  if (message.type === "assistant") return assistantRecords(message)
  if (message.type === "shell" && hasText(message, "command")) {
    return [{ id: message.id, messageId: message.id, kind: "shell" }]
  }
  if (message.type === "synthetic" && !isOwnNotice(message)) {
    return [{ id: message.id, messageId: message.id, kind: "synthetic" }]
  }
  return []
}

export function sourceRecordsOf(messages: readonly SessionMessage[]): SourceRecord[] {
  return messages.flatMap(recordsOfMessage)
}

export function keepMessageIndexOf(messages: readonly SessionMessage[], keepID: string): number {
  const messageId = keepID.split("#")[0]
  return messages.findIndex((message) => message.id === messageId)
}

export function keepRecordIndexOf(messages: readonly SessionMessage[], keepID: string): number {
  const index = keepMessageIndexOf(messages, keepID)
  if (index < 0) return -1
  return sourceRecordsOf(messages.slice(0, index)).length
}

export function recordIndexOf(records: readonly SourceRecord[], id: string, edge: "first" | "last"): number {
  const exact = records.findIndex((record) => record.id === id)
  if (exact >= 0) return exact
  if (edge === "first") return records.findIndex((record) => record.messageId === id)
  return records.findLastIndex((record) => record.messageId === id)
}
