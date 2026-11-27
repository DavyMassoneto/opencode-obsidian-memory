import { describe, expect, it } from "vitest"

import { decisionParts } from "#src/opencode"
import type { DecisionPrompt } from "#src/usecases"

describe("decisionParts", () => {
  it("asks the gate question about the message state", () => {
    const prompt: DecisionPrompt = {
      state: { message: "How do we deploy?", project: "loja", folder: "D:/Projects/loja" },
      questions: {
        needed: {
          type: "bool",
          instructions: "Memory could answer this.",
          criteria: { true: "Asks about work", false: "Small talk" },
        },
      },
    }

    const parts = decisionParts(prompt)
    expect(parts.questions).toEqual([
      {
        type: "predicate",
        name: "needed",
        instructions: "Memory could answer this.",
        criteria: { true: "Asks about work", false: "Small talk" },
      },
    ])
    const input = parts.input[0]
    if (input?.type !== "text") throw new Error("the state must travel as text")
    expect(JSON.parse(input.text)).toEqual({
      message: "How do we deploy?",
      project: "loja",
      folder: "D:/Projects/loja",
    })
  })

  it("asks the relevance question about one candidate", () => {
    const prompt: DecisionPrompt = {
      state: {
        message: "How do we deploy?",
        candidate: { statement: "Deploy on Fridays", body: "Deploy releases on Fridays." },
      },
      questions: {
        relevant: {
          type: "bool",
          instructions: "This note helps.",
          criteria: { true: "Same subject", false: "Other subject" },
        },
      },
    }

    const parts = decisionParts(prompt)
    expect(parts.questions).toEqual([
      {
        type: "predicate",
        name: "relevant",
        instructions: "This note helps.",
        criteria: { true: "Same subject", false: "Other subject" },
      },
    ])
    const input = parts.input[0]
    if (input?.type !== "text") throw new Error("the state must travel as text")
    expect(JSON.parse(input.text)).toEqual({
      message: "How do we deploy?",
      candidate: { statement: "Deploy on Fridays", body: "Deploy releases on Fridays." },
    })
  })
})
