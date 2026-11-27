import {
  type BranchSummaryRecord,
  type ChunkPlanRequest,
  type ChunkRange,
  type CompactionDueRequest,
  type CompactionRecord,
  type ConsolidatedRecord,
  type CustomMessageRecord,
  type Ledger,
  type LedgerObservation,
  ledgerOf,
  type MapNote,
  type MapVault,
  type MessageRecord,
  type ObservationsRecord,
  type ObserverDraft,
  type OtherRecord,
  type RecordPart,
  type SavedNote,
  type SessionRecord,
} from "#src/domain"

const defaultLocalTime = "2026-10-26T13:35:00"

function messageRecord(
  id: string,
  role: MessageRecord["role"],
  toolName: string | null,
  parts: RecordPart[],
  tokens: number,
): MessageRecord {
  return { kind: "message", id, role, toolName, localTime: defaultLocalTime, tokens, parts, saved: null }
}

function textPart(text: string): RecordPart {
  return { kind: "text", text }
}

export function userRecord(id: string, text: string, tokens: number): MessageRecord {
  return messageRecord(id, "user", null, [textPart(text)], tokens)
}

export function assistantRecord(id: string, text: string, tokens: number): MessageRecord {
  return messageRecord(id, "assistant", null, [textPart(text)], tokens)
}

export function assistantPartsRecord(id: string, parts: RecordPart[], tokens: number): MessageRecord {
  return messageRecord(id, "assistant", null, parts, tokens)
}

export function toolCallPart(text: string): RecordPart {
  return { kind: "toolCall", text }
}

export function toolResultRecord(id: string, toolName: string, text: string, tokens: number): MessageRecord {
  return messageRecord(id, "toolResult", toolName, [textPart(text)], tokens)
}

export function shellRecord(id: string, text: string, tokens: number): MessageRecord {
  return messageRecord(id, "bashExecution", null, [textPart(text)], tokens)
}

export function customMessageRecord(id: string, customType: string, text: string, tokens: number): CustomMessageRecord {
  return { kind: "custom-message", id, customType, localTime: defaultLocalTime, tokens, text }
}

export function branchSummaryRecord(id: string, text: string, tokens: number): BranchSummaryRecord {
  return { kind: "branch-summary", id, localTime: null, tokens, text }
}

export function withLocalTime(record: MessageRecord, localTime: string | null): MessageRecord {
  return { ...record, localTime }
}

export function withoutTime(record: MessageRecord): MessageRecord {
  return { ...record, localTime: null }
}

export function observation(id: string, content: string): LedgerObservation {
  return { id, content, tokens: Math.ceil(content.length / 4) }
}

export function observationsRecord(
  id: string,
  fromId: string,
  coversUpToId: string,
  observations: LedgerObservation[],
): ObservationsRecord {
  return { kind: "observations", id, data: { fromId, coversUpToId, observations } }
}

export function sizedObservation(id: string, tokens: number): LedgerObservation {
  return { id, content: `observation ${id}`, tokens }
}

export function consolidatedRecord(id: string, observationIds: string[], journey: string): ConsolidatedRecord {
  return { kind: "consolidated", id, data: { observationIds, journey } }
}

export function ledgerHolding(observations: LedgerObservation[], consolidatedIds: string[]): Ledger {
  const records: SessionRecord[] = [userRecord("u1", "one", 1), observationsRecord("o1", "u1", "u1", observations)]
  if (consolidatedIds.length > 0) records.push(consolidatedRecord("c1", consolidatedIds, "journey"))
  return ledgerOf(records)
}

export function savedRecord(id: string, vault: SavedNote["vault"], path: string): MessageRecord {
  return { ...toolResultRecord(id, "memory_add", `saved ${path}`, 1), saved: { vault, path } }
}

export function compactionRecord(id: string, firstKeptEntryId: string): CompactionRecord {
  return { kind: "compaction", id, firstKeptEntryId }
}

export function otherRecord(id: string): OtherRecord {
  return { kind: "other", id }
}

export function mapNote(path: string, type: MapNote["type"], dontForget: boolean): MapNote {
  return { path, type, dontForget }
}

export function mapVault(vault: MapVault["vault"], name: string, notes: MapNote[], problems: string[]): MapVault {
  return { vault, name, notes, problems }
}

export function chunkRange(fromId: string, coversUpToId: string): ChunkRange {
  return { fromId, coversUpToId }
}

export function turn(number: number, tokens: number): MessageRecord {
  if (number % 2 === 1) return userRecord(`r${number}`, `message ${number}`, tokens)
  return assistantRecord(`r${number}`, `message ${number}`, tokens)
}

export function conversation(count: number, tokens: number): SessionRecord[] {
  const records: SessionRecord[] = []
  for (let number = 1; number <= count; number++) records.push(turn(number, tokens))
  return records
}

export function observedAfterTwoAndFour(seen: LedgerObservation): SessionRecord[] {
  return [
    turn(1, 10),
    turn(2, 10),
    observationsRecord("o1", "r1", "r2", [seen]),
    turn(3, 10),
    turn(4, 10),
    observationsRecord("o2", "r3", "r4", [seen]),
    turn(5, 10),
    turn(6, 10),
  ]
}

export function recordsWithThreeChunks(
  early: LedgerObservation,
  middleLater: LedgerObservation,
  middleEarlier: LedgerObservation,
  late: LedgerObservation,
): SessionRecord[] {
  return [
    turn(1, 10),
    turn(2, 10),
    observationsRecord("o1", "r1", "r2", [early]),
    turn(3, 10),
    turn(4, 10),
    observationsRecord("o2", "r3", "r4", [middleLater, middleEarlier]),
    turn(5, 10),
    turn(6, 10),
    observationsRecord("o3", "r5", "r6", [late]),
  ]
}

export function lojaVault(): MapVault {
  return mapVault(
    "project",
    "loja",
    [
      mapNote("search/Chose SQLite FTS5 over a vector DB.md", "decision", false),
      mapNote("pnpm/Use pnpm, never npm.md", "rule", true),
      mapNote("csv/CSV files use a semicolon separator.md", "rule", false),
      mapNote("deploy/Deploy only with release.sh.md", "rule", false),
    ],
    [],
  )
}

export function globalMemoryVault(): MapVault {
  return mapVault(
    "global",
    "Global memory",
    [
      mapNote("windows/git is not on PATH in PowerShell.md", "lesson", false),
      mapNote("profile/User talks in Brazilian Portuguese.md", "fact", true),
    ],
    [],
  )
}

export function observerReply(observations: ObserverDraft[]): string {
  return JSON.stringify({ observations })
}

export function compactionDueRequest(changes: Partial<CompactionDueRequest>): CompactionDueRequest {
  return {
    contextTokens: 50,
    records: conversation(6, 10),
    atContextTokens: 50,
    chunkTokens: 30,
    ...changes,
  }
}

export function chunkPlan(records: SessionRecord[], changes: Partial<ChunkPlanRequest>): ChunkPlanRequest {
  return {
    records,
    ledger: ledgerOf(records),
    inFlight: [],
    failed: [],
    attempted: [],
    chunkTokens: 25,
    concurrency: 4,
    nowMs: 0,
    until: null,
    ...changes,
  }
}
