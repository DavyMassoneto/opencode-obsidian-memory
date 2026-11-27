import type { TranscriptMessage } from "#src/opencode/session"
import type { WindowEntry } from "#src/usecases"
import { TOOL_OUTPUT_MAX_CHARS } from "./constants.ts"

function truncateToolOutput(value: string): string {
  if (value.length <= TOOL_OUTPUT_MAX_CHARS) return value
  let end = 0
  let kept = 0
  for (const char of value) {
    if (kept === TOOL_OUTPUT_MAX_CHARS) break
    end += char.length
    kept++
  }
  return `${value.slice(0, end)}\n[truncated]`
}

function fileNameOf(name: string | null | undefined): string {
  if (typeof name === "string") return `: ${name}`
  return ""
}

function skillLines(message: TranscriptMessage): string[] {
  if (message.type !== "user") return []
  const lines: string[] = []
  if (message.skills) {
    for (const skill of message.skills) {
      if (typeof skill.text === "string") lines.push(`[Skill activated: ${skill.name}]\n${skill.text}`)
    }
  }
  return lines
}

function attachmentLines(message: TranscriptMessage): string[] {
  if (message.type !== "user") return []
  const lines: string[] = []
  if (message.files) {
    for (const file of message.files) {
      let name = "inline attachment"
      if (typeof file.name === "string") name = file.name
      else if (file.source.type === "uri") name = file.source.uri
      lines.push(`[Attached ${file.mime}: ${name}]`)
    }
  }
  return lines
}

function userText(message: TranscriptMessage): string {
  if (message.type !== "user") return ""
  return [...skillLines(message), `[User]: ${message.text}`, ...attachmentLines(message)].join("\n")
}

function assistantText(message: TranscriptMessage): string {
  if (message.type !== "assistant") return ""
  const lines: string[] = []
  for (const part of message.content) {
    if (part.type === "text") {
      lines.push(`[Assistant]: ${part.text}`)
      continue
    }
    if (part.type !== "tool") continue
    let input = ""
    if (typeof part.state.input === "string") input = part.state.input
    else input = JSON.stringify(part.state.input)
    lines.push(`[Assistant tool call]: ${part.name}(${input})`)
    if (part.state.status === "completed") {
      const texts = part.state.content.map((item) => {
        if (item.type === "text") return item.text
        return `[Attached ${item.mime}${fileNameOf(item.name)}]`
      })
      lines.push(`[Tool result]: ${truncateToolOutput(texts.join("\n"))}`)
    }
    if (part.state.status === "error") lines.push(`[Tool error]: ${part.state.error.message}`)
  }
  return lines.join("\n")
}

function shellText(message: TranscriptMessage): string {
  if (message.type !== "shell") return ""
  const background = message.metadata?.background
  if (typeof background === "boolean" && background) return ""
  let output = ""
  if (message.output) output = truncateToolOutput(message.output.output)
  return `[Shell]: ${message.command}\n${output}`
}

export function windowTextOf(message: TranscriptMessage): string {
  if (message.type === "user") return userText(message)
  if (message.type === "assistant") return assistantText(message)
  if (message.type === "synthetic") return `[Synthetic context]: ${message.text}`
  if (message.type === "skill") return `[Skill activated: ${message.name}]\n${message.text}`
  if (message.type === "shell") return shellText(message)
  if (message.type === "location-switched") {
    return `[User]: The working directory has been changed to ${message.location.directory}.`
  }
  return ""
}

export function windowEntriesOf(messages: readonly TranscriptMessage[]): WindowEntry[] {
  const entries: WindowEntry[] = []
  for (const message of messages) {
    const text = windowTextOf(message)
    if (text.length === 0) continue
    entries.push({ id: message.id, isUser: message.type === "user", text })
  }
  return entries
}

export function previousKeptRecentOf(messages: readonly TranscriptMessage[]): boolean {
  const [first] = messages
  if (first?.type !== "compaction") return false
  if (first.status !== "completed") return false
  const recent = first.metadata?.recent
  return typeof recent === "string" && recent.length > 0
}
