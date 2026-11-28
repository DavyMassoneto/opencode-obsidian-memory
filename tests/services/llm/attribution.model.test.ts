import { expect, test } from "vitest"

import { parseAttributionReply } from "#src/domain"
import { attributionStep, type CompletionPort } from "#src/services"
import { csvCheck, omnirouteCompletion, transcriptCheck } from "#test-helpers"

const MODEL = { provider: "omniroute", id: "cc/claude-haiku-5-5" }

const SAMPLES = 3

test("the live model answers every attribution check with one JSON object", async () => {
  const complete = omnirouteCompletion(MODEL.id)
  const failures: string[] = []
  for (const check of [transcriptCheck(), csvCheck()]) {
    for (let sample = 0; sample < SAMPLES; sample++) {
      let raw = ""
      const measuring: CompletionPort = async (request) => {
        const reply = await complete(request)
        if (reply.status === "completed") raw = reply.text
        return reply
      }
      const step = await attributionStep(
        { model: MODEL, thinking: "low", signal: new AbortController().signal, check },
        measuring,
      )
      if (step.succeeded) continue
      const parsed = parseAttributionReply(raw)
      failures.push(JSON.stringify({ recordId: check.recordId, problems: step.problems, raw, parsed }))
    }
  }
  expect(failures, `attribution replies that did not produce verdicts: ${failures.join("\n")}`).toEqual([])
})
