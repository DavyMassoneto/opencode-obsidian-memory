import type { ToolResultPart } from "@opencode/ai"
import type { SessionRequestMessage } from "@opencode/plugin/promise/session"

import type { TranscriptMessage } from "#src/opencode/session"
import { MEMORY_NOTICE_METADATA_KEY, MEMORY_NOTICE_METADATA_VALUE } from "#src/opencode/ui/constants"
import { assistantTextsMatch, checkpointMatches, visibleTextMatches } from "./snapshot-checkpoint.ts"
import type { CompactionCall, CompactionCallResult, LiveAssistantMessage } from "./types.ts"

function isOwnNotice(message: TranscriptMessage): boolean {
  if (message.type !== "synthetic") return false
  return message.metadata?.[MEMORY_NOTICE_METADATA_KEY] === MEMORY_NOTICE_METADATA_VALUE
}

function snapshotHasMedia(snapshot: readonly SessionRequestMessage[]): boolean {
  return snapshot.some((message) => message.role === "user" && message.content.some((part) => part.type === "media"))
}

function liveHasUnrepresented(live: readonly TranscriptMessage[]): boolean {
  for (const message of live) {
    if (message.type === "system") return true
    if (message.type === "user" && message.files && message.files.length > 0) return true
    if (message.type === "user" && message.skills && message.skills.length > 0) return true
    if (message.type === "compaction" && message.status === "completed" && message.native) return true
  }
  return false
}

function excludedIds(live: readonly TranscriptMessage[]): Set<string> {
  const pending = (message: TranscriptMessage) => message.type === "compaction" && message.status !== "completed"
  return new Set(live.filter((message) => isOwnNotice(message) || pending(message)).map((message) => message.id))
}

function liveSource(message: TranscriptMessage, excluded: ReadonlySet<string>): boolean {
  if (excluded.has(message.id)) return false
  if (message.type === "compaction") return message.status === "completed"
  return (
    message.type === "user" || message.type === "assistant" || message.type === "synthetic" || message.type === "shell"
  )
}

function snapshotIds(snapshot: readonly SessionRequestMessage[], excluded: ReadonlySet<string>): string[] | null {
  const ids: string[] = []
  for (const message of snapshot) {
    if (message.role === "system" || message.role === "tool") continue
    if (typeof message.id !== "string") return null
    if (excluded.has(message.id)) continue
    ids.push(message.id)
  }
  return ids
}

function liveIds(live: readonly TranscriptMessage[], excluded: ReadonlySet<string>): string[] {
  return live.filter((message) => liveSource(message, excluded)).map((message) => message.id)
}

function sameOrder(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false
  return left.every((id, index) => id === right[index])
}

function snapshotCalls(snapshot: readonly SessionRequestMessage[]): CompactionCall[] {
  const calls: CompactionCall[] = []
  for (const message of snapshot) {
    if (message.role !== "assistant") continue
    for (const part of message.content) {
      if (part.type === "tool-call") calls.push({ id: part.id, name: part.name, input: JSON.stringify(part.input) })
    }
  }
  return calls
}

function liveCalls(live: readonly TranscriptMessage[]): CompactionCall[] | null {
  const calls: CompactionCall[] = []
  for (const message of live) {
    if (message.type !== "assistant") continue
    for (const part of message.content) {
      if (part.type !== "tool") continue
      if (part.state.status !== "completed" && part.state.status !== "error") return null
      calls.push({ id: part.id, name: part.name, input: JSON.stringify(part.state.input) })
    }
  }
  return calls
}

function sameCalls(left: readonly CompactionCall[], right: readonly CompactionCall[]): boolean {
  if (left.length !== right.length) return false
  return left.every((call, index) => {
    const other = right[index]
    return other?.id === call.id && other.name === call.name && other.input === call.input
  })
}

function snapshotResultText(result: ToolResultPart["result"]): string | null {
  if (result.type === "text" || result.type === "error") {
    if (typeof result.value !== "string") return null
    return result.value
  }
  if (result.type !== "content") return null
  const texts: string[] = []
  for (const item of result.value) {
    if (item.type !== "text") return null
    texts.push(item.text)
  }
  return texts.join("\n")
}

function snapshotResults(snapshot: readonly SessionRequestMessage[]): CompactionCallResult[] | null {
  const results: CompactionCallResult[] = []
  for (const message of snapshot) {
    if (message.role !== "tool") continue
    for (const part of message.content) {
      const text = snapshotResultText(part.result)
      if (typeof text !== "string") return null
      results.push({ id: part.id, text })
    }
  }
  return results
}

function liveResultText(part: LiveAssistantMessage["content"][number]): string | null {
  if (part.type !== "tool") return null
  if (part.state.status === "error") return part.state.error.message
  if (part.state.status !== "completed") return null
  const texts: string[] = []
  for (const content of part.state.content) {
    if (content.type !== "text") return null
    texts.push(content.text)
  }
  return texts.join("\n")
}

function liveResults(live: readonly TranscriptMessage[]): CompactionCallResult[] | null {
  const results: CompactionCallResult[] = []
  for (const message of live) {
    if (message.type !== "assistant") continue
    for (const part of message.content) {
      if (part.type !== "tool") continue
      if (part.state.status !== "completed" && part.state.status !== "error") continue
      const text = liveResultText(part)
      if (typeof text !== "string") return null
      results.push({ id: part.id, text })
    }
  }
  return results
}

function sameResults(left: readonly CompactionCallResult[], right: readonly CompactionCallResult[]): boolean {
  if (left.length !== right.length) return false
  return left.every((item, index) => item.id === right[index]?.id && item.text === right[index]?.text)
}

export function snapshotCoveredThrough(snapshot: readonly SessionRequestMessage[]): string | null {
  for (let index = snapshot.length - 1; index >= 0; index--) {
    const message = snapshot[index]
    if (message && message.role !== "system" && message.role !== "tool" && typeof message.id === "string") {
      return message.id
    }
  }
  return null
}

export function snapshotMatches(
  snapshot: readonly SessionRequestMessage[],
  live: readonly TranscriptMessage[],
): boolean {
  if (snapshotHasMedia(snapshot)) return false
  if (liveHasUnrepresented(live)) return false
  const excluded = excludedIds(live)
  const wanted = snapshotIds(snapshot, excluded)
  if (!wanted || wanted.length === 0) return false
  if (!sameOrder(wanted, liveIds(live, excluded))) return false
  if (
    !visibleTextMatches(
      snapshot,
      live.filter((message) => !excluded.has(message.id)),
    )
  )
    return false
  const calls = liveCalls(live)
  if (!calls) return false
  if (!sameCalls(snapshotCalls(snapshot), calls)) return false
  const results = liveResults(live)
  if (!results) return false
  const wantedResults = snapshotResults(snapshot)
  if (!wantedResults) return false
  if (!sameResults(wantedResults, results)) return false
  if (!assistantTextsMatch(snapshot, live)) return false
  return checkpointMatches(snapshot, live)
}
