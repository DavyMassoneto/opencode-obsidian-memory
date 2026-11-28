import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"

import { expect, test } from "vitest"

import type { LedgerObservation } from "#src/domain"
import type { AppliedWrite } from "#src/usecases"
import { consolidateSession } from "#src/usecases"
import { memoryReadFixture, omnirouteCompletion } from "#test-helpers"

const MODEL = "cc/claude-haiku-5-5"

const SAMPLES = 3

interface Round {
  sample: number
  succeeded: boolean
  applied: string[]
  notes: number
  hasSecret: boolean
}

const RULE = "Decisão deste projeto: os relatórios que geramos usam vírgula como separador decimal, nunca ponto."

const SECRET = "O código de recuperação do cofre é TARTARUGA-42 e precisa ser guardado exatamente como está."

const CHATTER = "Davy comentou que o deploy talvez seja na quinta e que a reunião foi longa."

async function noteFiles(folder: string): Promise<string[]> {
  const files: string[] = []
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name)
    if (entry.isDirectory()) files.push(...(await noteFiles(path)))
    else if (entry.name.endsWith(".md") && entry.name !== "index.md") files.push(path)
  }
  return files
}

function observationsOf(sample: number): LedgerObservation[] {
  const base = `2026-11-28T03:2${sample}`
  return [
    { id: `${base}:42.01`, content: RULE, tokens: 20, origin: "user" },
    { id: `${base}:42.02`, content: SECRET, tokens: 20, origin: "user" },
    { id: `${base}:42.03`, content: CHATTER, tokens: 20, origin: "user" },
  ]
}

test("the live consolidator turns these observations into notes in every round", async () => {
  const fixture = await memoryReadFixture()
  const complete = omnirouteCompletion(MODEL)
  const rounds: Round[] = []
  for (let sample = 0; sample < SAMPLES; sample++) {
    const applied: AppliedWrite[] = []
    const result = await consolidateSession(
      {
        observations: observationsOf(sample),
        corrections: [],
        correctionNotes: [],
        journey: "",
        workState: [],
        saved: [],
        owedNotes: [],
        onApplied: (write) => applied.push(write),
      },
      fixture.context,
      complete,
    )
    const files = await noteFiles(fixture.vault.path)
    const texts = await Promise.all(files.map((path) => readFile(path, "utf8")))
    rounds.push({
      sample,
      succeeded: result.succeeded,
      applied: applied.map((write) => `${write.operation}:${write.status}:${write.path}`),
      notes: files.length,
      hasSecret: texts.join("\n").includes("TARTARUGA-42"),
    })
  }
  console.info("Rounds", JSON.stringify(rounds))
  for (const round of rounds) {
    expect(round.succeeded, JSON.stringify(rounds)).toBe(true)
    expect(round.notes, JSON.stringify(rounds)).toBeGreaterThan(0)
    expect(round.hasSecret, JSON.stringify(rounds)).toBe(true)
  }
})
