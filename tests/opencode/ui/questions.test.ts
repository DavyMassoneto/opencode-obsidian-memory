import { describe, expect, it } from "vitest"

import type { PortQuestion } from "#src/opencode"
import { formAnswerOf, questionToolInput } from "#src/opencode"

const sessionID = "ses_a"

const select: PortQuestion = {
  sessionID,
  kind: "select",
  title: "Which vault?",
  message: "Pick the vault the note goes to.",
  options: [
    { value: "work", title: "Work" },
    { value: "personal", title: "Personal" },
  ],
}

const input: PortQuestion = { sessionID, kind: "input", title: "Vault path", message: "", options: [] }

const confirm: PortQuestion = { sessionID, kind: "confirm", title: "Save it?", message: "", options: [] }

describe("questionToolInput", () => {
  it("asks one question with the title as its header and the option titles as labels", () => {
    expect(questionToolInput(select)).toStrictEqual({
      questions: [
        {
          question: "Pick the vault the note goes to.",
          header: "Which vault?",
          options: [{ label: "Work" }, { label: "Personal" }],
        },
      ],
    })
  })

  it("offers Yes and No for a confirmation", () => {
    expect(questionToolInput(confirm)).toStrictEqual({
      questions: [{ question: "Save it?", header: "Save it?", options: [{ label: "Yes" }, { label: "No" }] }],
    })
  })

  it("asks for free text with no options", () => {
    expect(questionToolInput(input)).toStrictEqual({
      questions: [{ question: "Vault path", header: "Vault path", options: [] }],
    })
  })
})

describe("formAnswerOf", () => {
  it("turns the chosen label back into the value the question offered", () => {
    expect(formAnswerOf(select, [["Personal"]])).toBe("personal")
  })

  it("keeps a value that comes back as a value", () => {
    expect(formAnswerOf(select, [["work"]])).toBe("work")
  })

  it("refuses a choice the question never offered", () => {
    expect(formAnswerOf(select, [["Other"]])).toBeNull()
  })

  it("turns Yes and No into a boolean", () => {
    expect(formAnswerOf(confirm, [["Yes"]])).toBe(true)
    expect(formAnswerOf(confirm, [["No"]])).toBe(false)
    expect(formAnswerOf(confirm, [["Maybe"]])).toBeNull()
  })

  it("trims free text and keeps an empty answer as the offered default", () => {
    expect(formAnswerOf(input, [["  C:/vaults/work  "]])).toBe("C:/vaults/work")
    expect(formAnswerOf(input, [["   "]])).toBe("")
  })

  it("refuses an answer with no question answered", () => {
    expect(formAnswerOf(input, [])).toBeNull()
    expect(formAnswerOf(input, [[]])).toBeNull()
  })
})
