import type { ObservationOrigin } from "#src/domain/observation-ledger/origin"
import { ACTIONABLE_CATEGORIES, ACTIVE_ORIGINS, GATED_CATEGORIES, PROPOSAL_MARKERS } from "./constants.ts"
import type { LedgerObservation, SummaryParts, TaskState } from "./types.ts"

function isActiveOrigin(origin: ObservationOrigin | undefined): boolean {
  if (typeof origin !== "string") return true
  return ACTIVE_ORIGINS.includes(origin)
}

export function isActionable(category: LedgerObservation["category"]): boolean {
  if (typeof category !== "string") return false
  return ACTIONABLE_CATEGORIES.includes(category)
}

export function isGated(category: LedgerObservation["category"]): boolean {
  if (typeof category !== "string") return false
  return GATED_CATEGORIES.includes(category)
}

export function isProposalContent(content: string): boolean {
  const lowered = content.toLowerCase()
  for (const marker of PROPOSAL_MARKERS) {
    if (lowered.includes(marker)) return true
  }
  return false
}

export function effectiveContent(item: LedgerObservation): string {
  if (item.provenance === "checkpoint-update") return item.content
  if (!isActionable(item.category)) return item.content
  if (item.category === "pending" && isProposalContent(item.content)) return item.content
  if (!isActiveOrigin(item.origin)) return item.content
  if (typeof item.evidence === "string") return item.evidence
  if (typeof item.quote !== "string") return item.content
  return item.quote
}

export function isAnchoredUserOrder(item: LedgerObservation): boolean {
  if (!isActionable(item.category)) return false
  if (item.category === "pending" && isProposalContent(item.content)) return false
  if (!isActiveOrigin(item.origin)) return false
  if (typeof item.sourceId !== "string") return false
  if (typeof item.quote !== "string") return false
  if (typeof item.evidence !== "string") return false
  return typeof item.sourceIndex === "number"
}

function orderIndex(value: number | undefined): number {
  if (typeof value === "number") return value
  return Number.MAX_SAFE_INTEGER
}

function byTaskOrder(left: LedgerObservation, right: LedgerObservation): number {
  const source = orderIndex(left.sourceIndex) - orderIndex(right.sourceIndex)
  if (source !== 0) return source
  return orderIndex(left.quoteIndex) - orderIndex(right.quoteIndex)
}

function addGated(state: TaskState, item: LedgerObservation): void {
  if (!isActiveOrigin(item.origin)) {
    state.observations.push(item)
    return
  }
  if (item.category === "objective") state.objective.push(item)
  if (item.category === "instruction") state.instructions.push(item)
}

function addClassified(state: TaskState, item: LedgerObservation): void {
  switch (item.category) {
    case "objective":
    case "instruction":
      addGated(state, item)
      return
    case "pending":
      state.pending.push(item)
      return
    case "done":
      state.done.push(item)
      return
    case "verification":
      state.verifications.push(item)
      return
    case "artifact":
      state.artifacts.push(item)
      return
    default:
      state.observations.push(item)
  }
}

function hasClassified(state: TaskState): boolean {
  if (state.objective.length > 0) return true
  if (state.instructions.length > 0) return true
  if (state.done.length > 0) return true
  if (state.verifications.length > 0) return true
  if (state.artifacts.length > 0) return true
  return state.pending.length > 0
}

export function taskStateOf(observations: LedgerObservation[]): TaskState {
  const state: TaskState = {
    objective: [],
    instructions: [],
    done: [],
    verifications: [],
    artifacts: [],
    pending: [],
    observations: [],
    classified: false,
  }
  for (const item of observations) addClassified(state, item)
  state.objective.sort(byTaskOrder)
  state.instructions.sort(byTaskOrder)
  state.classified = hasClassified(state)
  return state
}

export function summaryNeedsFallback(parts: SummaryParts): boolean {
  const state = taskStateOf(parts.observations)
  if (state.classified) return false
  if (parts.journey.trim().length > 0) return false
  if (parts.workState) {
    if (parts.workState.length > 0) return false
  }
  return parts.observations.length > 0
}
