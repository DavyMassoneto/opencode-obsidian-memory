import type { ToolAnswer } from "#src/opencode/tool-response"
import type { AddedMemory, AddMemoryResult, ExistingMemoryRefusal } from "#src/usecases"
import { NO_PROJECT_GUIDANCE, SAME_POINT_GUIDANCE, SETUP_GUIDANCE } from "./constants.ts"
import type { AddRefusal } from "./types.ts"

export function respondTo(result: AddMemoryResult): ToolAnswer {
  if (result.succeeded) return savedAnswer(result.output)
  switch (result.reason) {
    case "exists":
      return existsAnswer(result)
    case "invalid":
      return { text: ["Not saved. Fix and call again:", ...result.problems.map(dashed)].join("\n"), failed: true }
    case "no-project":
      return {
        text: [...result.problems, `Config: ${result.configPath}`, NO_PROJECT_GUIDANCE].join("\n"),
        failed: true,
      }
    case "not-configured":
    case "invalid-config":
      return { text: [...result.problems, SETUP_GUIDANCE].join("\n"), failed: true }
    case "unreadable":
      return { text: [...result.problems, `Config: ${result.configPath}`].join("\n"), failed: true }
    default:
      return { text: result.problems.join("\n"), failed: true }
  }
}

function existsAnswer(refusal: AddRefusal): ToolAnswer {
  if (!("existing" in refusal)) return { text: refusal.problems.join("\n"), failed: true }
  return { text: describeExisting(refusal), failed: true }
}

function describeExisting(refusal: ExistingMemoryRefusal): string {
  const { note } = refusal.existing
  const problems = refusal.problems.map((problem) => `Not saved: ${problem}.`)
  return [...problems, "", `Current note (${note.frontmatter.type}):`, note.body, "", SAME_POINT_GUIDANCE].join("\n")
}

function savedAnswer(memory: AddedMemory): ToolAnswer {
  const warnings = memory.maintenanceProblems.map((problem) => `Maintenance warning: ${problem}`)
  return { text: [`Saved in ${memory.vaultName}: ${memory.notePath}`, ...warnings].join("\n"), failed: false }
}

function dashed(problem: string): string {
  return `- ${problem}`
}
