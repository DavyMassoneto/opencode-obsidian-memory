import {
  DONT_FORGET_LABEL,
  INDEX_TEXT_COLLATOR,
  NOTE_LINE_SEPARATOR,
  PROBLEM_SEPARATOR,
} from "#src/domain/folder-index"
import {
  ARTIFACTS_BULLET,
  ARTIFACTS_HEADING,
  CONSOLIDATED_BULLET,
  EMPTY_MAP_LINE,
  INSTRUCTIONS_BULLET,
  INSTRUCTIONS_HEADING,
  JOURNEY_BULLET,
  JOURNEY_CORRECTIONS_LEAD,
  JOURNEY_HEADING,
  MAP_BULLET,
  MAP_HEADING,
  MAP_INSTRUCTION,
  OBJECTIVE_BULLET,
  OBJECTIVE_HEADING,
  OBSERVATION_SEPARATOR,
  OBSERVATIONS_BULLET,
  OBSERVATIONS_HEADING,
  ORIGIN_MARKS,
  PENDING_BULLET,
  PENDING_HEADING,
  SUMMARY_CLOSING,
  SUMMARY_LEAD,
  WORK_STATE_BULLET,
  WORK_STATE_HEADING,
  WORK_STATE_LEAD,
} from "./constants.ts"
import { presentedContent } from "./origin.ts"
import { effectiveContent, isAnchoredUserOrder, taskStateOf } from "./task-state.ts"
import { textTokens } from "./tokens.ts"
import type { LedgerObservation, MapBudget, MapNote, MapVault, SummaryParts, TaskState } from "./types.ts"

function noteLine(note: MapNote): string {
  const parts = [`\`${note.path}\``, note.type]
  if (note.dontForget) parts.push(DONT_FORGET_LABEL)
  return `- ${parts.join(NOTE_LINE_SEPARATOR)}`
}

function byPath(left: MapNote, right: MapNote): number {
  return INDEX_TEXT_COLLATOR.compare(left.path, right.path)
}

function projectFirst(vaults: MapVault[]): MapVault[] {
  return [...vaults.filter((vault) => vault.vault === "project"), ...vaults.filter((vault) => vault.vault === "global")]
}

function spend(budget: MapBudget, text: string): boolean {
  const cost = textTokens(text)
  if (cost > budget.remaining) return false
  budget.remaining -= cost
  return true
}

function vaultBlock(vault: MapVault, budget: MapBudget): string {
  const notes = [...vault.notes].sort(byPath)
  if (vault.problems.length === 0 && notes.length === 0) return ""
  const heading = `### ${vault.vault} vault (${vault.name})`
  if (!spend(budget, heading)) {
    budget.omitted += notes.length
    return ""
  }
  const lines = [heading]
  if (vault.problems.length > 0) {
    lines.push(`Could not read the ${vault.vault} vault: ${vault.problems.join(PROBLEM_SEPARATOR)}.`)
    return lines.join("\n")
  }
  for (const note of notes) {
    const line = noteLine(note)
    if (budget.stopped || !spend(budget, line)) {
      budget.stopped = true
      budget.omitted++
      continue
    }
    lines.push(line)
  }
  return lines.join("\n")
}

export function renderMemoryMap(vaults: MapVault[], budgetTokens: number): string {
  const header = [MAP_HEADING, MAP_INSTRUCTION]
  const budget: MapBudget = {
    remaining: budgetTokens - textTokens(MAP_HEADING) - textTokens(MAP_INSTRUCTION),
    stopped: false,
    omitted: 0,
  }
  const blocks = projectFirst(vaults)
    .map((vault) => vaultBlock(vault, budget))
    .filter((block) => block.length > 0)
  if (blocks.length === 0 && budget.omitted === 0) return [header.join("\n"), EMPTY_MAP_LINE].join("\n\n")
  if (budget.omitted > 0) {
    const last = blocks.pop()
    const omitted = `${budget.omitted} more notes are not listed; memory_search finds them.`
    if (last) blocks.push(`${last}\n${omitted}`)
    else header.push(omitted)
  }
  return [header.join("\n"), ...blocks].join("\n\n")
}

function hasWorkState(parts: SummaryParts, state: TaskState): boolean {
  if (parts.workState) {
    if (parts.workState.length > 0) return true
  }
  if (state.done.length > 0) return true
  return state.verifications.length > 0
}

function introOf(parts: SummaryParts, journey: string, state: TaskState): string {
  const bullets: string[] = []
  if (journey.length > 0) bullets.push(JOURNEY_BULLET)
  if (state.objective.length > 0) bullets.push(OBJECTIVE_BULLET)
  if (state.instructions.length > 0) bullets.push(INSTRUCTIONS_BULLET)
  if (hasWorkState(parts, state)) bullets.push(WORK_STATE_BULLET)
  if (state.artifacts.length > 0) bullets.push(ARTIFACTS_BULLET)
  if (state.pending.length > 0) bullets.push(PENDING_BULLET)
  if (parts.map.length > 0) bullets.push(MAP_BULLET)
  if (state.observations.length > 0) bullets.push(OBSERVATIONS_BULLET)
  if (parts.retained?.length) bullets.push(CONSOLIDATED_BULLET)
  return [SUMMARY_LEAD, bullets.join("\n"), SUMMARY_CLOSING].join("\n\n")
}

function showsToolProvenance(item: LedgerObservation): boolean {
  if (item.provenance !== "tool") return false
  if (typeof item.evidence !== "string") return false
  if (typeof item.origin !== "string") return true
  return item.origin === "unverified"
}

function toolLine(item: LedgerObservation, evidence: string): string {
  const read = `${ORIGIN_MARKS.tool} ${evidence}`
  if (item.content === evidence) return read
  if (evidence.includes(item.content)) return read
  return `${read} (observer note, not certified: ${item.content})`
}

function presentedLine(item: LedgerObservation): string {
  if (isAnchoredUserOrder(item)) return effectiveContent(item)
  const evidence = item.evidence
  if (showsToolProvenance(item) && typeof evidence === "string") return toolLine(item, evidence)
  return presentedContent({ ...item, content: effectiveContent(item) })
}

function structuredLine(item: LedgerObservation): string {
  return `- ${presentedLine(item)}`
}

function numberedLine(item: LedgerObservation, index: number): string {
  return `${index + 1}. ${presentedLine(item)}`
}

function observationLine(item: LedgerObservation): string {
  return `${item.id}${OBSERVATION_SEPARATOR}${presentedLine(item)}`
}

function bulletSection(heading: string, items: LedgerObservation[]): string {
  return [heading, ...items.map(structuredLine)].join("\n")
}

function instructionsSection(items: LedgerObservation[]): string {
  return [INSTRUCTIONS_HEADING, ...items.map(numberedLine)].join("\n")
}

function observationsSection(items: LedgerObservation[]): string {
  return `${OBSERVATIONS_HEADING}\n${items.map(observationLine).join("\n")}`
}

function addWorkLine(lines: string[], seen: Set<string>, line: string): void {
  if (seen.has(line)) return
  seen.add(line)
  lines.push(line)
}

function workStateSection(parts: SummaryParts, state: TaskState): string {
  const lines: string[] = []
  const seen = new Set<string>()
  if (parts.workState) {
    for (const item of parts.workState) addWorkLine(lines, seen, `- ${item.text}`)
  }
  for (const item of state.done) addWorkLine(lines, seen, structuredLine(item))
  for (const item of state.verifications) addWorkLine(lines, seen, structuredLine(item))
  if (lines.length === 0) return ""
  return [WORK_STATE_HEADING, WORK_STATE_LEAD, ...lines].join("\n")
}

function retainedSection(retained: LedgerObservation[] | undefined): string {
  if (!retained) return ""
  if (retained.length === 0) return ""
  return ["## Consolidated observations", ...retained.map(observationLine)].join("\n")
}

function journeySection(journey: string, corrections: LedgerObservation[]): string {
  const section = `${JOURNEY_HEADING}\n${journey}`
  if (corrections.length === 0) return section
  return [section, [JOURNEY_CORRECTIONS_LEAD, ...corrections.map(observationLine)].join("\n")].join("\n\n")
}

export function renderCompactionSummary(parts: SummaryParts): string {
  const journey = parts.journey.trim()
  const state = taskStateOf(parts.observations)
  const sections: string[] = []
  if (journey.length > 0) sections.push(journeySection(journey, parts.corrections))
  if (state.objective.length > 0) sections.push(bulletSection(OBJECTIVE_HEADING, state.objective))
  if (state.instructions.length > 0) sections.push(instructionsSection(state.instructions))
  const work = workStateSection(parts, state)
  if (work.length > 0) sections.push(work)
  if (state.artifacts.length > 0) sections.push(bulletSection(ARTIFACTS_HEADING, state.artifacts))
  if (state.pending.length > 0) sections.push(bulletSection(PENDING_HEADING, state.pending))
  if (parts.map.length > 0) sections.push(parts.map)
  if (state.observations.length > 0) sections.push(observationsSection(state.observations))
  const retained = retainedSection(parts.retained)
  if (retained.length > 0) sections.push(retained)
  if (sections.length === 0) return ""
  return [introOf(parts, journey, state), ...sections].join("\n\n")
}
