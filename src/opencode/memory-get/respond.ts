import { SETUP_GUIDANCE } from "#src/opencode/memory-add"
import type { ToolAnswer } from "#src/opencode/tool-response"
import type { CompleteMemoryFile, GetMemoryRequest, GetMemoryResult } from "#src/usecases"
import { GET_FIELD_SEPARATOR, GET_NEEDS_FIXING_HEADING, UNCLOSED_NOTICE } from "./constants.ts"

export function respondToGet(request: Pick<GetMemoryRequest, "vault" | "path">, result: GetMemoryResult): ToolAnswer {
  if (result.succeeded) {
    if (result.output.kind === "folder") return { text: result.output.text, failed: false }
    return noteAnswer(request, result.output.file)
  }
  switch (result.reason) {
    case "unclosed-frontmatter":
      return {
        text: [UNCLOSED_NOTICE, GET_NEEDS_FIXING_HEADING, ...result.problems.map(dashed)].join("\n"),
        failed: true,
      }
    case "not-configured":
    case "invalid-config":
      return { text: [...result.problems, SETUP_GUIDANCE].join("\n"), failed: true }
    default:
      return { text: result.problems.join("\n"), failed: true }
  }
}

function noteAnswer(request: Pick<GetMemoryRequest, "vault" | "path">, file: CompleteMemoryFile): ToolAnswer {
  const analysis = file.analysis
  const problems = [...analysis.frontmatterProblems, ...analysis.nameProblems, ...analysis.bodyProblems]
  const lines = [[request.vault, request.path].join(GET_FIELD_SEPARATOR), file.text]
  if (problems.length > 0) lines.push(GET_NEEDS_FIXING_HEADING, ...problems.map(dashed))
  return { text: lines.join("\n"), failed: false }
}

function dashed(problem: string): string {
  return `- ${problem}`
}
