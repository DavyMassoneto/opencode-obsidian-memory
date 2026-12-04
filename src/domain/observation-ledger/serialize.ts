import { CHARS_PER_TOKEN, NON_TEXT_OMITTED, UNKNOWN_MINUTE } from "./constants.ts"
import { isSourceRecord } from "./records.ts"
import type { ChunkRange, RecordPart, SessionRecord, SourceRecord } from "./types.ts"

function minuteOf(localTime: string | null): string {
  if (!localTime) return UNKNOWN_MINUTE
  return localTime.replace("T", " ").slice(0, 16)
}

function partText(part: RecordPart): string {
  if (part.kind === "toolCall") return `[${part.text}]`
  if (part.kind === "omitted") return NON_TEXT_OMITTED
  return part.text
}

function labelOf(record: SourceRecord): string {
  if (record.kind === "custom-message") return `Custom (${record.customType})`
  if (record.kind === "branch-summary") return "Branch summary"
  if (record.role === "user") return "User"
  if (record.role === "assistant") return "Assistant"
  if (record.role === "bashExecution") return "Shell command"
  if (record.toolName) return `Tool result for ${record.toolName}`
  return "Tool result"
}

export function recordText(record: SourceRecord): string {
  if (record.kind !== "message") return record.text
  return record.parts
    .map(partText)
    .filter((text) => text.length > 0)
    .join("\n")
}

function endOfPart(body: string, start: number, maxChars: number): number {
  const end = start + maxChars
  if (end >= body.length) return body.length
  const window = body.slice(start, end)
  const line = window.lastIndexOf("\n")
  if (line >= 0) return start + line + 1
  const space = window.lastIndexOf(" ")
  if (space >= 0) return start + space + 1
  const last = body.charCodeAt(end - 1)
  if (last >= 0xd800 && last <= 0xdbff) return end - 1
  return end
}

function* blocksOf(record: SourceRecord, maxChars: number): Generator<string> {
  const body = recordText(record)
  const header = `[Source entry id: ${record.id}]\n[${labelOf(record)} @ ${minuteOf(record.localTime)}]: `
  let start = 0
  while (start < body.length) {
    const end = endOfPart(body, start, maxChars)
    yield header + body.slice(start, end)
    start = end
  }
}

export function observerTextPages(records: SessionRecord[], range: ChunkRange, chunkTokens: number): string[] {
  const from = records.findIndex((record) => record.id === range.fromId)
  const to = records.findIndex((record) => record.id === range.coversUpToId)
  if (from < 0 || to < from || chunkTokens < 1) return []
  const maxChars = chunkTokens * CHARS_PER_TOKEN
  const pages: string[] = []
  let page = ""
  for (const record of records.slice(from, to + 1)) {
    if (!isSourceRecord(record)) continue
    for (const block of blocksOf(record, maxChars)) {
      if (page && page.length + 2 + block.length > maxChars) {
        pages.push(page)
        page = ""
      }
      if (page) page += "\n\n"
      page += block
    }
  }
  if (page) pages.push(page)
  return pages
}
