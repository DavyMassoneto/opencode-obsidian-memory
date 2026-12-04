import { type CheckpointState, COMPACTION_DETAILS_TYPE, localTimestamp, type SessionRecord } from "#src/usecases"
import type { TranscriptMessage } from "./types.ts"

export function checkpointRecords(
  message: TranscriptMessage,
  checkpoint: CheckpointState | undefined,
): SessionRecord[] {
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
  if (message.metadata?.type === COMPACTION_DETAILS_TYPE && checkpoint) {
    records.push({ kind: "other", id: `${message.id}:checkpoint`, checkpoint })
  }
  return records
}
