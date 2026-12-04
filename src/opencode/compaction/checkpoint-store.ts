import { createHash } from "node:crypto"

import type { StorageDomain } from "@opencode/plugin/promise/storage"
import { Value } from "typebox/value"

import type { TranscriptMessage } from "#src/opencode/session"
import { type CheckpointState, CheckpointStateSchema, COMPACTION_DETAILS_TYPE } from "#src/usecases"

function keyOf(sessionID: string, summary: string): string {
  const digest = createHash("sha256").update(summary).digest("hex")
  return `session/${sessionID}/checkpoints/${digest}`
}

export async function saveCheckpoint(
  storage: StorageDomain,
  sessionID: string,
  summary: string,
  checkpoint: CheckpointState,
): Promise<void> {
  await storage.set(keyOf(sessionID, summary), checkpoint)
}

export async function savedCheckpoint(
  storage: StorageDomain,
  sessionID: string,
  message: TranscriptMessage | undefined,
): Promise<CheckpointState | undefined> {
  if (message?.type !== "compaction" || message.status !== "completed" || message.native) return undefined
  if (message.metadata?.type !== COMPACTION_DETAILS_TYPE) return undefined
  const saved = await storage.get(keyOf(sessionID, message.summary))
  if (Value.Check(CheckpointStateSchema, saved)) return saved
  return undefined
}
