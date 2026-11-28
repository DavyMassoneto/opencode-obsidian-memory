import { expect, test } from "vitest"

import type { AppliedWrite } from "#src/usecases"
import { captureMemory } from "#src/usecases"
import { memoryReadFixture, omnirouteCompletion } from "#test-helpers"

const MODEL = { provider: "omniroute", id: "cc/claude-haiku-5-5" }

const MATERIAL = [
  {
    label: "2026-11-28T03:22:42.01",
    text: "Decisão deste projeto: os relatórios que geramos usam vírgula como separador decimal, nunca ponto.",
  },
  {
    label: "2026-11-28T03:22:42.02",
    text: "O código de recuperação do cofre é TARTARUGA-42 e precisa ser guardado exatamente como está.",
  },
]

test("a consolidation of a batch writes at least one note", async () => {
  const fixture = await memoryReadFixture()
  const applied: AppliedWrite[] = []
  const result = await captureMemory(
    {
      kind: "consolidate",
      model: MODEL,
      thinking: "low",
      material: MATERIAL,
      explicitSaves: [],
      onApplied: (write) => applied.push(write),
    },
    fixture.context,
    omnirouteCompletion(MODEL.id),
  )
  console.info("Applied", JSON.stringify(applied))
  expect(result.succeeded, JSON.stringify(result)).toBe(true)
  expect(applied.some((write) => write.status === "applied")).toBe(true)
})
