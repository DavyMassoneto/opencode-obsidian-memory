import { describe, expect, it } from "vitest"

import type { PortQuestion } from "#src/opencode"
import { validateAnswer } from "#src/opencode"

const select: PortQuestion = {
  sessionID: "ses_a",
  kind: "select",
  title: "Which vault?",
  message: "",
  options: [
    { value: "work", title: "Work" },
    { value: "personal", title: "Personal" },
  ],
}

describe("validateAnswer", () => {
  it("accepts an option the question offered", () => {
    expect(validateAnswer(select, "work")).toEqual({ ok: true, value: "work" })
  })

  it("refuses an option it did not offer", () => {
    expect(validateAnswer(select, "other")).toEqual({ ok: false })
  })

  it("accepts a text answer, trims it, and keeps an empty one as the offered default", () => {
    const input: PortQuestion = { sessionID: "ses_a", kind: "input", title: "Vault path", message: "", options: [] }
    expect(validateAnswer(input, "  C:/vaults/work  ")).toEqual({ ok: true, value: "C:/vaults/work" })
    expect(validateAnswer(input, "   ")).toEqual({ ok: true, value: "" })
    expect(validateAnswer(input, null)).toEqual({ ok: false })
  })

  it("accepts only a boolean for a confirmation", () => {
    const confirm: PortQuestion = { sessionID: "ses_a", kind: "confirm", title: "Save it?", message: "", options: [] }
    expect(validateAnswer(confirm, true)).toEqual({ ok: true, value: true })
    expect(validateAnswer(confirm, false)).toEqual({ ok: true, value: false })
    expect(validateAnswer(confirm, "yes")).toEqual({ ok: false })
    expect(validateAnswer(confirm, null)).toEqual({ ok: false })
  })
})
