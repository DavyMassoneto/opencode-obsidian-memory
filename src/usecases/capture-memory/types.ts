import type {
  CaptureAction,
  CaptureInput,
  CaptureKind,
  CaptureObservation,
  ChatModelReference,
  CompletionPort,
  MaterialItem,
  MemoryScope,
  ReadObservation,
  ThinkingLevel,
} from "#src/services"
import type { Failed, Succeeded } from "#src/shared"
import type { ArchiveMemoryResult } from "#src/usecases/archive-memory"
import type { MemoryOperationContext } from "#src/usecases/operation-context"
import type { MemoryResolutionRefusal } from "#src/usecases/resolve-memory"
import type { SucceedMemoryResult } from "#src/usecases/succeed-memory"
import type { UpdateMemoryResult } from "#src/usecases/update-memory"

export type { CompletionPort, CompletionRequest, MaterialItem } from "#src/services"

export interface ExplicitSave {
  vault: MemoryScope
  path: string
}

export interface UnreadableNote {
  kind: "unreadable"
  existence: "gone" | "present" | "unknown"
  detail: string
}

export interface CaptureRun {
  kind: CaptureKind
  material: MaterialItem[]
  model: ChatModelReference
  thinking: ThinkingLevel
  explicitSaves: ExplicitSave[]
  onApplied?: AppliedListener
}

export interface NextStepResult {
  asked: number
  outcome: "again" | "retry" | "stopped" | "failed"
}

export interface AppliedWrite {
  operation: "add" | "update" | "archive" | "succeed"
  status: "applied" | "conflict" | "refused"
  vault: MemoryScope
  path: string
  detail: string
}

export interface CaptureReport {
  reviewed: boolean
  applied: AppliedWrite[]
}

export interface CaptureFailure extends Failed {
  reason: "model-failed" | "interrupted"
  report: CaptureReport
}

export type CaptureMemoryResult = Succeeded<CaptureReport> | MemoryResolutionRefusal | CaptureFailure

export interface NonWriteActions {
  action: "search" | "get" | "list" | "finish"
}

export type WriteAction = Exclude<CaptureAction, NonWriteActions>

export type FinishedWrite = UpdateMemoryResult | ArchiveMemoryResult | SucceedMemoryResult

export interface StepSettings {
  kind: CaptureKind
  model: ChatModelReference
  thinking: ThinkingLevel
  signal: AbortSignal
}

export interface CaptureBase extends StepSettings {
  context: CaptureInput["context"]
  explicitSaves: ReadObservation[]
  limits: CaptureInput["limits"]
}

export type AppliedListener = (write: AppliedWrite) => void

export interface ReviewTools {
  context: MemoryOperationContext
  complete: CompletionPort
  report: CaptureReport
  onApplied: AppliedListener | null
}

export type NextStep = "continue" | "stop"

export interface ListingDiscriminant {
  kind: "listing"
}

export type ListedNote = Extract<CaptureObservation, ListingDiscriminant>["notes"][number]

export interface ChangeDiscriminant {
  action: "update" | "archive" | "succeed"
}

export type ChangeAction = Extract<WriteAction, ChangeDiscriminant>
