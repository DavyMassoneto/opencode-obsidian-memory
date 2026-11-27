import { describe, expect, it } from "vitest"

import { mergeCompactionSettings } from "#src/domain"

describe("mergeCompactionSettings", () => {
  it("falls back to OpenCode's defaults when no document sets compaction", () => {
    expect(mergeCompactionSettings([])).toStrictEqual({ keepTokens: 15000, auto: true })
  })

  it("takes the whole compaction object from the last document, as OpenCode does per key", () => {
    const documents = [
      { path: "global.jsonc", keepTokens: 20000, auto: false },
      { path: "project.jsonc", keepTokens: 4000 },
    ]
    expect(mergeCompactionSettings(documents)).toStrictEqual({ keepTokens: 4000, auto: true, from: "project.jsonc" })
  })

  it("fills the field a document omits with the default", () => {
    const documents = [{ path: "project.jsonc", auto: false }]
    expect(mergeCompactionSettings(documents)).toStrictEqual({ keepTokens: 15000, auto: false, from: "project.jsonc" })
  })

  it("keeps zero tokens, which means every message is compacted", () => {
    const documents = [{ path: "project.jsonc", keepTokens: 0 }]
    expect(mergeCompactionSettings(documents)).toStrictEqual({ keepTokens: 0, auto: true, from: "project.jsonc" })
  })
})
