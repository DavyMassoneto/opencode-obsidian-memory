import { Value } from "typebox/value"

import type {
  JevAnswers,
  JevClassifierPort,
  JevClassifierResult,
  JevClassifyRequest,
  JevSource,
  JevUsage,
} from "#src/usecases"
import { JEV_API, JEV_MISSING, TYPESAFE_PROVIDER } from "./constants.ts"
import { decisionParts } from "./prompt.ts"
import { TypesafeAnswerSchema } from "./schemas.ts"
import type {
  AnsweredKind,
  AnsweringModelReport,
  ClassifierAvailable,
  DecisionAnswer,
  DecisionGenerator,
  GenerateNative,
  GenerateTokens,
} from "./types.ts"

export function answeringModelOf(native: GenerateNative): AnsweringModelReport {
  if (!Value.Check(TypesafeAnswerSchema, native)) return { succeeded: false }
  return { succeeded: true, output: native.typesafe.model }
}

export function jevSource(generate: DecisionGenerator, available: ClassifierAvailable): JevSource {
  return async (model) => {
    const found = await available(model)
    if (!found) return { available: false, reason: JEV_MISSING }
    return { available: true, classifier: classifierOf(generate, model) }
  }
}

function classifierOf(generate: DecisionGenerator, model: string): JevClassifierPort {
  return { classify: (request) => classify(generate, model, request) }
}

async function classify(
  generate: DecisionGenerator,
  model: string,
  request: JevClassifyRequest,
): Promise<JevClassifierResult> {
  const parts = decisionParts(request.context)
  try {
    const result = await generate.decisions({
      model: { providerID: TYPESAFE_PROVIDER, id: model },
      input: parts.input,
      questions: parts.questions,
    })
    return answered(result, parts.questions[0]?.name)
  } catch (error) {
    if (!(error instanceof Error)) throw error
    return { ...emptyResult(model), stopReason: "error", errorMessage: error.message.slice(0, 300) }
  }
}

function answered(result: DecisionAnswer, name: string | undefined): JevClassifierResult {
  const answeredBy = answeringModelOf(result.native)
  if (!answeredBy.succeeded) return unreportedModel()
  const answer = result.answers.find((item) => item.name === name)
  const answers: JevAnswers = {}
  if (answer?.type === "predicate" && name === "needed")
    answers.needed = { type: "bool", probability: answer.probability }
  if (answer?.type === "predicate" && name === "relevant") {
    answers.relevant = { type: "bool", probability: answer.probability }
  }
  const outcome: JevClassifierResult = { ...emptyResult(answeredBy.output), answers }
  const usage = usageOf(result.tokens)
  if (usage) outcome.usage = usage
  if (answer?.type !== "predicate") outcome.errorMessage = reasonOf(answer)
  return outcome
}

function unreportedModel(): JevClassifierResult {
  return { ...emptyResult(""), errorMessage: "the decision model did not report which version answered" }
}

function usageOf(tokens: GenerateTokens | undefined): JevUsage | null {
  if (!tokens) return null
  if (typeof tokens.input !== "number" && typeof tokens.output !== "number") return null
  const input = numberOrZero(tokens.input)
  const output = numberOrZero(tokens.output)
  return {
    input,
    output,
    cacheRead: 0,
    cacheWrite: 0,
    totalTokens: input + output,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
  }
}

function numberOrZero(value: number | undefined): number {
  if (typeof value === "number") return value
  return 0
}

function reasonOf(answer: AnsweredKind | undefined): string {
  if (!answer) return "the decision model answered no question"
  return `the decision model answered with ${answer.type}`
}

function emptyResult(model: string): JevClassifierResult {
  return {
    api: JEV_API,
    provider: TYPESAFE_PROVIDER,
    model,
    answers: {},
    stopReason: "stop",
    timestamp: Date.now(),
  }
}
