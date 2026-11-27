import type { PortQuestion, RawAnswer, ValidatedAnswer } from "./types.ts"

export function validateAnswer(question: PortQuestion, answer: RawAnswer): ValidatedAnswer {
  if (question.kind === "confirm") return validated(typeof answer === "boolean", answer)
  if (typeof answer !== "string") return { ok: false }
  const text = answer.trim()
  if (question.kind === "input") return { ok: true, value: text }
  for (const option of question.options) {
    if (option.value === text) return { ok: true, value: text }
  }
  return { ok: false }
}

function validated(accepted: boolean, value: RawAnswer): ValidatedAnswer {
  if (accepted) return { ok: true, value }
  return { ok: false }
}
