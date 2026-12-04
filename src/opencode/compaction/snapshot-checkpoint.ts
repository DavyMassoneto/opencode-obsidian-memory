import type { SessionRequestMessage } from "@opencode/plugin/promise/session"

import type { TranscriptMessage } from "#src/opencode/session"
import { CHECKPOINT_PREFIX } from "./constants.ts"

function assistantText(message: SessionRequestMessage): string {
  return message.content
    .flatMap((part) => {
      if (part.type === "text") return [part.text]
      return []
    })
    .join("")
}

function liveText(message: TranscriptMessage): string {
  if (message.type !== "assistant") return ""
  return message.content
    .flatMap((part) => {
      if (part.type === "text") return [part.text]
      return []
    })
    .join("")
}

export function assistantTextsMatch(
  snapshot: readonly SessionRequestMessage[],
  live: readonly TranscriptMessage[],
): boolean {
  for (const message of snapshot) {
    if (message.role !== "assistant" || typeof message.id !== "string") continue
    const other = live.find((candidate) => candidate.id === message.id)
    if (other?.type !== "assistant") return false
    if (liveText(other) !== assistantText(message)) return false
  }
  return true
}

function checkpointSourceMatches(text: string, message: TranscriptMessage): boolean {
  if (message.type !== "compaction") return false
  if (message.status !== "completed" || message.native) return false
  if (message.summary.length === 0) return false
  if (!text.includes(message.summary)) return false
  const recent = message.metadata?.recent
  if (typeof recent !== "string" || recent.length === 0) return true
  return text.includes(recent)
}

export function snapshotText(snapshot: readonly SessionRequestMessage[], id: string): string | null {
  const message = snapshot.find((candidate) => candidate.id === id)
  if (message?.role !== "user") return null
  const parts: string[] = []
  for (const part of message.content) {
    if (part.type === "text") parts.push(part.text)
  }
  return parts.join("\n")
}

function userTextMatches(snapshot: readonly SessionRequestMessage[], live: readonly TranscriptMessage[]): boolean {
  for (const message of live) {
    if (message.type !== "user" && message.type !== "synthetic") continue
    const text = snapshotText(snapshot, message.id)
    if (typeof text !== "string" || text !== message.text) return false
  }
  return true
}

function shellTextMatches(snapshot: readonly SessionRequestMessage[], live: readonly TranscriptMessage[]): boolean {
  for (const message of live) {
    if (message.type !== "shell") continue
    const text = snapshotText(snapshot, message.id)
    if (typeof text !== "string" || !text.includes(message.command)) return false
    if (message.output && !text.includes(message.output.output)) return false
  }
  return true
}

export function visibleTextMatches(
  snapshot: readonly SessionRequestMessage[],
  live: readonly TranscriptMessage[],
): boolean {
  if (!userTextMatches(snapshot, live)) return false
  return shellTextMatches(snapshot, live)
}

export function checkpointMatches(
  snapshot: readonly SessionRequestMessage[],
  live: readonly TranscriptMessage[],
): boolean {
  for (const message of live) {
    if (message.type !== "compaction" || message.status !== "completed") continue
    const text = snapshotText(snapshot, message.id)
    if (typeof text !== "string") return false
    if (!text.includes(CHECKPOINT_PREFIX)) return false
    if (!checkpointSourceMatches(text, message)) return false
  }
  return true
}
