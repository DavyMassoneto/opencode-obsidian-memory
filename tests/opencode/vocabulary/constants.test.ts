import { describe, expect, it } from "vitest"

import { MEMORY_SCOPE_LITERALS, MEMORY_SEARCH_SCOPE_LITERALS, NOTE_TYPE_LITERALS } from "#src/opencode"
import { MemoryDraftSchema, MemoryScopeSchema } from "#src/services"

describe("memory vocabulary", () => {
  it("accepts every note type the vault writes", () => {
    expect([...NOTE_TYPE_LITERALS]).toEqual([...MemoryDraftSchema.properties.type.enum])
  })

  it("accepts every memory scope the vault resolves", () => {
    expect([...MEMORY_SCOPE_LITERALS]).toEqual([...MemoryScopeSchema.enum])
  })

  it("searches the two scopes and both together", () => {
    expect([...MEMORY_SEARCH_SCOPE_LITERALS]).toEqual([...MemoryScopeSchema.enum, "both"])
  })
})
