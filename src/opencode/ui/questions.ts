import { CONFIRM_NO, CONFIRM_YES } from "./constants.ts"
import type { FormOption, FormQuestion, PortQuestion, QuestionToolInput, RawAnswer } from "./types.ts"

export function questionToolInput(question: PortQuestion): QuestionToolInput {
  return { questions: [formQuestionOf(question)] }
}

export function formAnswerOf(question: PortQuestion, answers: string[][]): RawAnswer {
  const answered = answers.at(0)
  if (!answered) return null
  const text = answered.at(0)
  if (typeof text !== "string") return null
  return answerOfText(question, text.trim())
}

function formQuestionOf(question: PortQuestion): FormQuestion {
  if (question.message.length > 0) {
    return { question: question.message, header: question.title, options: optionsOf(question) }
  }
  return { question: question.title, header: question.title, options: optionsOf(question) }
}

function optionsOf(question: PortQuestion): FormOption[] {
  if (question.kind === "confirm") return [{ label: CONFIRM_YES }, { label: CONFIRM_NO }]
  if (question.kind === "input") return []
  return question.options.map((option) => ({ label: option.title }))
}

function answerOfText(question: PortQuestion, text: string): RawAnswer {
  if (question.kind === "confirm") return confirmationOf(text)
  if (question.kind === "input") return text
  return selectedValueOf(question, text)
}

function confirmationOf(text: string): RawAnswer {
  if (text === CONFIRM_YES) return true
  if (text === CONFIRM_NO) return false
  return null
}

function selectedValueOf(question: PortQuestion, text: string): RawAnswer {
  for (const option of question.options) {
    if (option.value === text) return option.value
    if (option.title === text) return option.value
  }
  return null
}
