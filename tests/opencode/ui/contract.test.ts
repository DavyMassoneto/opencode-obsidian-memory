import { Schema } from "effect"
import { describe, expect, it } from "vitest"

import { NotifyEventInput } from "#src/opencode"

describe("NotifyEventInput", () => {
  it("reads a notice with each level", () => {
    for (const level of ["info", "warning", "error"]) {
      expect(Schema.is(NotifyEventInput)({ sessionID: "ses_a", message: "Saved.", level })).toBe(true)
    }
  })

  it("refuses a notice without a level or with a level it does not know", () => {
    expect(Schema.is(NotifyEventInput)({ sessionID: "ses_a", message: "Saved." })).toBe(false)
    expect(Schema.is(NotifyEventInput)({ sessionID: "ses_a", message: "Saved.", level: "success" })).toBe(false)
  })
})
