import type { Context } from "@opencode/plugin/promise/plugin"

import type { Absent, Succeeded } from "#src/shared"

export type DecisionGenerator = Context["experimental"]["generate"]

export type ClassifierAvailable = (model: string) => Promise<boolean>

export interface CandidateStateInput {
  message: string
  candidate: CandidateContentInput
}

export interface CandidateContentInput {
  statement: string
  body: string
}

export interface MessageStateInput {
  message: string
  project: string | null
  folder: string
}

export type DecisionStateInput = MessageStateInput | CandidateStateInput

export interface DecisionInputText {
  type: "text"
  text: string
}

export type DecisionInputPart = DecisionInputText

export interface DecisionCriteriaPart {
  true?: string
  false?: string
}

export interface DecisionQuestionPart {
  type: "predicate"
  name: string
  instructions: string
  criteria?: DecisionCriteriaPart
}

export interface GenerateTokens {
  input?: number
  output?: number
}

export interface AnsweredKind {
  type: string
}

export interface DecisionParts {
  input: DecisionInputPart[]
  questions: DecisionQuestionPart[]
}

export type DecisionAnswer = Awaited<ReturnType<DecisionGenerator["decisions"]>>

export type GenerateNative = DecisionAnswer["native"]

export type AnsweringModelReport = Succeeded<string> | Absent
