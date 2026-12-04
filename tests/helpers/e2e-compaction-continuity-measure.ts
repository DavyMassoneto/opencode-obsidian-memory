import Type from "typebox"
import { Value } from "typebox/value"

import { type ObservationsRecorded, ObservationsRecordedSchema } from "#src/domain"
import { recordIndexOf, sourceRecordsOf } from "./e2e-compaction-continuity-records.ts"
import { AssistantMessageSchema } from "./e2e-opencode-schemas.ts"
import { toolParts } from "./e2e-opencode-session.ts"
import { MemoryStore } from "./e2e-opencode-store.ts"
import type { SessionMessage } from "./e2e-opencode-types.ts"

export interface ContinuityFact {
  readonly label: string
  readonly pattern: RegExp
}

interface ObservedRange {
  readonly fromId: string
  readonly coversUpToId: string
}

interface PrefixGap {
  readonly messageId: string
  readonly boundary: string
}

interface PrefixCoverage {
  readonly prefixRecords: number
  readonly coveredRecords: number
  readonly ranges: number
  readonly unresolvedRanges: number
  readonly rangesCrossingKeep: number
  readonly rangesPastKeep: number
  readonly tailRecordsCovered: number
  readonly gaps: readonly PrefixGap[]
}

interface FactMeasure {
  readonly hit: readonly string[]
  readonly missed: readonly string[]
  readonly total: number
}

interface SummarySections {
  readonly journeyChars: number
  readonly workStateItems: number
  readonly observationLines: number
}

const RecordedEnvelopeSchema = Type.Object({
  type: Type.Literal("observations"),
  allPagesRead: Type.Optional(Type.Literal(true)),
  data: ObservationsRecordedSchema,
})

interface MessageSpan {
  readonly from: number
  readonly to: number
}

const OBSERVATION_LINE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/gm

const WORK_STATE_ITEM = /^- /gm

export function measureFacts(facts: readonly ContinuityFact[], text: string): FactMeasure {
  const hit: string[] = []
  const missed: string[] = []
  for (const fact of facts) {
    if (fact.pattern.test(text)) hit.push(fact.label)
    else missed.push(fact.label)
  }
  return { hit, missed, total: facts.length }
}

export function toolOutputBefore(messages: readonly SessionMessage[], before: number): string {
  const texts: string[] = []
  for (const message of messages.slice(0, before)) {
    if (!Value.Check(AssistantMessageSchema, message)) continue
    for (const part of toolParts(message)) {
      const content = part.state.content
      if (!content) continue
      for (const piece of content) {
        if (typeof piece.text === "string") texts.push(piece.text)
      }
    }
  }
  return texts.join("\n")
}

export function serializedFrom(messages: readonly SessionMessage[], from: number): string {
  return messages
    .slice(from)
    .map((message) => JSON.stringify(message))
    .join("\n")
}

interface RecordedRange extends ObservationsRecorded {
  allPagesRead?: true
}

export function rangesOf(databasePath: string, sessionID: string): RecordedRange[] {
  const store = MemoryStore.openForPlugin(databasePath, "opencode-obsidian-memory")
  try {
    const ranges: RecordedRange[] = []
    for (const row of store.values(sessionID)) {
      if (row.type !== "observations") continue
      const parsed = JSON.parse(row.value)
      if (!Value.Check(RecordedEnvelopeSchema, parsed)) continue
      const range: RecordedRange = parsed.data
      if (parsed.allPagesRead) range.allPagesRead = parsed.allPagesRead
      ranges.push(range)
    }
    return ranges
  } finally {
    store.close()
  }
}

export function instructionsInOrder(text: string): boolean {
  const first = text.search(/read[^\n]{0,80}receipt/i)
  if (first < 0) return false
  return /(?:read|verif)[^\n]{0,80}clean-?up/i.test(text.slice(first + 1))
}

export function prefixCoverage(
  messages: readonly SessionMessage[],
  keepIndex: number,
  ranges: readonly ObservedRange[],
): PrefixCoverage {
  const records = sourceRecordsOf(messages)
  const resolved = ranges.map((range) => ({
    from: recordIndexOf(records, range.fromId, "first"),
    to: recordIndexOf(records, range.coversUpToId, "last"),
  }))
  const spans = resolved.filter((span) => span.from >= 0 && span.to >= span.from)
  spans.sort((left, right) => left.from - right.from)
  const gaps: PrefixGap[] = []
  let covered = 0
  for (let index = 0; index < keepIndex; index += 1) {
    const record = records[index]
    if (!record) continue
    if (spans.some((span) => span.from <= index && index <= span.to)) covered += 1
    else gaps.push({ messageId: record.id, boundary: gapBoundary(spans, index) })
  }
  return {
    prefixRecords: keepIndex,
    coveredRecords: covered,
    ranges: ranges.length,
    unresolvedRanges: resolved.length - spans.length,
    rangesCrossingKeep: spans.filter((span) => span.from < keepIndex && span.to >= keepIndex).length,
    rangesPastKeep: spans.filter((span) => span.to >= keepIndex).length,
    tailRecordsCovered: records.filter(
      (_, index) => index >= keepIndex && spans.some((span) => span.from <= index && index <= span.to),
    ).length,
    gaps,
  }
}

function gapBoundary(spans: readonly MessageSpan[], index: number): string {
  if (spans.length === 0) return "no recorded range"
  const earlier = spans.filter((span) => span.to < index).length
  const later = spans.filter((span) => span.from > index).length
  if (earlier === 0) return "before the first recorded range"
  if (later === 0) return "after the last recorded range, before keepID"
  return `between recorded ranges ${earlier} and ${earlier + 1}`
}

export function summarySections(summary: string): SummarySections {
  return {
    journeyChars: sectionOf(summary, "## Journey").trim().length,
    workStateItems: countMatches(sectionOf(summary, "## Work state"), WORK_STATE_ITEM),
    observationLines: countMatches(sectionOf(summary, "## Observations"), OBSERVATION_LINE),
  }
}

function countMatches(text: string, pattern: RegExp): number {
  const found = text.match(pattern)
  if (!found) return 0
  return found.length
}

export function sectionOf(summary: string, heading: string): string {
  const start = summary.indexOf(`\n${heading}\n`)
  if (start < 0) return ""
  const body = summary.slice(start + heading.length + 2)
  const next = body.indexOf("\n## ")
  if (next < 0) return body
  return body.slice(0, next)
}
