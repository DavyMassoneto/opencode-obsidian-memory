import {
  type CaptureAction,
  type CaptureKind,
  type CaptureObservation,
  type CompletionPort,
  captureStep,
  type MaterialItem,
  type ReadObservation,
  refusalObservation,
} from "#src/services"
import { type MemoryOperationContext, memoryOperationInterruption } from "#src/usecases/operation-context"
import { resolveMemory } from "#src/usecases/resolve-memory"
import { applyWrite } from "./apply.ts"
import { INTERRUPTED, NOTE_REQUIRED, NOTE_REQUIRED_ATTEMPTS } from "./constants.ts"
import { observeGet, observeList, observeRead, observeSearch } from "./observe.ts"
import type {
  AppliedWrite,
  CaptureBase,
  CaptureFailure,
  CaptureMemoryResult,
  CaptureReport,
  CaptureRun,
  NextStep,
  NextStepResult,
  ReviewTools,
  StepSettings,
  WriteAction,
} from "./types.ts"

export async function captureMemory(
  run: CaptureRun,
  context: MemoryOperationContext,
  complete: CompletionPort,
): Promise<CaptureMemoryResult> {
  const resolved = await resolveMemory(context)
  if (!resolved.succeeded) {
    if (memoryOperationInterruption(context)) {
      return {
        succeeded: false,
        reason: "interrupted",
        problems: [INTERRUPTED],
        report: { reviewed: false, applied: [] },
      }
    }
    return resolved
  }
  const { config, project } = resolved.output
  const explicitSaves: ReadObservation[] = []
  for (const save of run.explicitSaves) {
    const read = await observeRead(save, context)
    if (typeof read !== "string") explicitSaves.push(read)
  }
  let projectName: string | null = null
  if (project) projectName = project.vault.name
  const base: CaptureBase = {
    ...stepSettings(run, context),
    context: { project: projectName, folder: context.workingFolder },
    explicitSaves,
    limits: { maxBodyChars: config.limits.maxBodyChars, maxStatementChars: config.limits.maxStatementChars },
  }
  const report: CaptureReport = { reviewed: false, applied: [] }
  let onApplied: ReviewTools["onApplied"] = null
  if (run.onApplied) onApplied = run.onApplied
  const tools: ReviewTools = { context, complete, report, onApplied }
  if (run.material.length > 0) {
    report.reviewed = true
    const failure = await reviewMaterial(run.material, base, tools)
    if (failure) return failure
  }
  return { succeeded: true, output: report }
}

function stepSettings(run: CaptureRun, context: MemoryOperationContext): StepSettings {
  return { kind: run.kind, model: run.model, thinking: run.thinking, signal: context.signal }
}

async function reviewMaterial(
  material: MaterialItem[],
  base: CaptureBase,
  tools: ReviewTools,
): Promise<CaptureFailure | null> {
  const observations: CaptureObservation[] = []
  let askedForNote = 0
  for (;;) {
    if (memoryOperationInterruption(tools.context)) return failureOf("interrupted", [INTERRUPTED], tools)
    const step = await captureStep({ ...base, material, observations }, tools.complete)
    if (!step.succeeded && "modelCall" in step) return modelCallFailureOf(step.problems, tools)
    if (!step.succeeded) {
      observations.push(refusalObservation(step.problems))
      continue
    }
    const decision = await next(step.output, observations, tools, base, askedForNote)
    askedForNote = decision.asked
    if (decision.outcome === "failed") return failureOf("model-failed", [NOTE_REQUIRED], tools)
    if (decision.outcome === "stopped") return endOfReview(tools)
  }
}

function modelCallFailureOf(problems: string[], tools: ReviewTools): CaptureFailure {
  if (memoryOperationInterruption(tools.context)) return failureOf("interrupted", [INTERRUPTED], tools)
  return failureOf("model-failed", problems, tools)
}

async function next(
  action: CaptureAction,
  observations: CaptureObservation[],
  tools: ReviewTools,
  base: CaptureBase,
  asked: number,
): Promise<NextStepResult> {
  const finish = finishStep(action, base.kind, tools.report.applied, asked)
  if (finish === "give-up") return { asked, outcome: "failed" }
  if (finish === "ask") {
    observations.push(refusalObservation([NOTE_REQUIRED]))
    return { asked: asked + 1, outcome: "retry" }
  }
  if ((await act(action, observations, tools)) === "stop") return { asked, outcome: "stopped" }
  return { asked, outcome: "again" }
}

function finishStep(action: CaptureAction, kind: CaptureKind, applied: AppliedWrite[], asked: number): string {
  if (action.action !== "finish") return "stop"
  if (!needsNote(kind, applied)) return "stop"
  if (asked < NOTE_REQUIRED_ATTEMPTS) return "ask"
  return "give-up"
}

function needsNote(kind: CaptureKind, applied: AppliedWrite[]): boolean {
  if (kind !== "consolidate") return false
  return !applied.some((write) => write.status === "applied")
}

function endOfReview(tools: ReviewTools): CaptureFailure | null {
  if (memoryOperationInterruption(tools.context)) return failureOf("interrupted", [INTERRUPTED], tools)
  return null
}

async function act(action: CaptureAction, observations: CaptureObservation[], tools: ReviewTools): Promise<NextStep> {
  const { context } = tools
  if (action.action === "finish") return "stop"
  if (action.action === "search") {
    observations.push(await observeSearch(action.vault, action.query, context))
  } else if (action.action === "get") {
    observations.push(await observeGet({ vault: action.vault, path: action.path }, context))
  } else if (action.action === "list") {
    observations.push(await observeList(action.vault, action.folder, context))
  } else {
    await write(action, observations, tools)
  }
  return "continue"
}

async function write(action: WriteAction, observations: CaptureObservation[], tools: ReviewTools): Promise<void> {
  const applied = await applyWrite(action, tools.context)
  tools.report.applied.push(applied)
  if (tools.onApplied) tools.onApplied(applied)
  observations.push({ kind: "write", ...applied })
}

function failureOf(reason: CaptureFailure["reason"], problems: string[], tools: ReviewTools): CaptureFailure {
  return { succeeded: false, reason, problems, report: tools.report }
}
