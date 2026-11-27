import type { CycleDiagnostic } from "#src/opencode/cycle-store"
import { DIAGNOSTIC_SLICE } from "./constants.ts"

export function jsonDiagnostic(source: string, status: string, text: string): CycleDiagnostic {
  return {
    source,
    status,
    length: text.length,
    head: text.slice(0, DIAGNOSTIC_SLICE),
    tail: text.slice(-DIAGNOSTIC_SLICE),
  }
}

export function looksLikeParseFailure(problems: readonly string[]): boolean {
  return problems.some((problem) => problem.toLowerCase().includes("json"))
}
