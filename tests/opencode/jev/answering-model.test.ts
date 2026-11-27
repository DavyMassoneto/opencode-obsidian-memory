import { describe, expect, it } from "vitest"

import { answeringModelOf } from "#src/opencode"

describe("answeringModelOf", () => {
  it("reads the Jev version that answered instead of the one requested", () => {
    expect(answeringModelOf({ typesafe: { model: "jev-1.14.0" } })).toEqual({ succeeded: true, output: "jev-1.14.0" })
    expect(answeringModelOf({ typesafe: { model: "jev-1.13.0" } })).toEqual({ succeeded: true, output: "jev-1.13.0" })
  })

  it("finds the Jev payload beside the other providers in the same response", () => {
    expect(answeringModelOf({ laya: { model: "multilingual" }, typesafe: { model: "jev-1.14.0" } })).toEqual({
      succeeded: true,
      output: "jev-1.14.0",
    })
  })

  it("reports nothing when the response does not say which model answered", () => {
    for (const native of [
      undefined,
      {},
      { typesafe: {} },
      { typesafe: { model: 5 } },
      { typesafe: { model: "" } },
      { typesafe: "jev-1.14.0" },
      { laya: { model: "multilingual" } },
    ]) {
      expect(answeringModelOf(native)).toEqual({ succeeded: false })
    }
  })
})
