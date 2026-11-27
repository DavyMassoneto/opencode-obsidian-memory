import type { DecisionPrompt } from "#src/usecases"
import type { DecisionParts, DecisionQuestionPart, DecisionStateInput } from "./types.ts"

export function decisionParts(prompt: DecisionPrompt): DecisionParts {
  const question = questionOf(prompt)
  return { input: [{ type: "text", text: JSON.stringify(stateOf(prompt)) }], questions: [question] }
}

function questionOf(prompt: DecisionPrompt): DecisionQuestionPart {
  if ("needed" in prompt.questions) {
    const { instructions, criteria } = prompt.questions.needed
    return { type: "predicate", name: "needed", instructions, criteria }
  }
  const { instructions, criteria } = prompt.questions.relevant
  return { type: "predicate", name: "relevant", instructions, criteria }
}

function stateOf(prompt: DecisionPrompt): DecisionStateInput {
  const state = prompt.state
  if ("candidate" in state) {
    return { message: state.message, candidate: { statement: state.candidate.statement, body: state.candidate.body } }
  }
  return { message: state.message, project: state.project, folder: state.folder }
}
