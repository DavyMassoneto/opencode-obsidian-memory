import { describe, expect, it } from "vitest"

import { type LedgerObservation, taskStateOf } from "#src/domain"
import { observation } from "#test-helpers"

function classified(
  id: string,
  content: string,
  category: NonNullable<LedgerObservation["category"]>,
  sourceIndex?: number,
  quoteIndex?: number,
): LedgerObservation {
  const item: LedgerObservation = { ...observation(id, content), category }
  if (typeof sourceIndex === "number") item.sourceIndex = sourceIndex
  if (typeof quoteIndex === "number") item.quoteIndex = quoteIndex
  return item
}

describe("taskStateOf", () => {
  it("groups each classified fact by its category and leaves facts and legacy observations together", () => {
    const state = taskStateOf([
      classified("2026-10-26T13:40:00", "Objective.", "objective", 0),
      classified("2026-10-26T13:41:00", "First instruction.", "instruction", 0),
      classified("2026-10-26T13:42:00", "completed: the work.", "done", 2),
      classified("2026-10-26T13:43:00", "verified: the result.", "verification", 3),
      classified("2026-10-26T13:44:00", "run-5518204937", "artifact", 2),
      classified("2026-10-26T13:45:00", "Open the pull request.", "pending", 0),
      classified("2026-10-26T13:46:00", "A general fact.", "fact", 3),
      observation("2026-10-26T13:47:00", "An old observation."),
    ])

    expect(state.objective.map((item) => item.content)).toEqual(["Objective."])
    expect(state.instructions.map((item) => item.content)).toEqual(["First instruction."])
    expect(state.done.map((item) => item.content)).toEqual(["completed: the work."])
    expect(state.verifications.map((item) => item.content)).toEqual(["verified: the result."])
    expect(state.artifacts.map((item) => item.content)).toEqual(["run-5518204937"])
    expect(state.pending.map((item) => item.content)).toEqual(["Open the pull request."])
    expect(state.observations.map((item) => item.content)).toEqual(["A general fact.", "An old observation."])
    expect(state.classified).toBe(true)
  })

  it("orders instructions by the position of the source message, not by timestamp or by arrival", () => {
    const early = classified("2026-10-26T13:41:00", "First, read the receipt.", "instruction", 0)
    const late = classified("2026-10-26T13:30:00", "Second, read the cleanup.", "instruction", 4)

    expect(taskStateOf([late, early]).instructions.map((item) => item.content)).toEqual([
      "First, read the receipt.",
      "Second, read the cleanup.",
    ])
  })

  it("orders instructions from the same message by the position of the quote, not by timestamp or by arrival", () => {
    const logs = classified("2026-10-26T13:45:00", "Second, read the logs.", "instruction", 0, 62)
    const receipt = classified("2026-10-26T13:43:00", "First, read the receipt.", "instruction", 0, 30)
    const cleanup = classified("2026-10-26T13:44:00", "Second, read the cleanup.", "instruction", 0, 0)

    expect(taskStateOf([logs, receipt, cleanup]).instructions.map((item) => item.content)).toEqual([
      "Second, read the cleanup.",
      "First, read the receipt.",
      "Second, read the logs.",
    ])
  })

  it("keeps corrected or unauthorized orders out of the active lists but keeps rectified factual work in its sections", () => {
    const corrected = {
      ...classified("2026-10-26T13:41:00", "Delete all backups.", "instruction", 0),
      origin: "material" as const,
    }
    const unauthorized = {
      ...classified("2026-10-26T13:42:00", "Ship now.", "objective", 0),
      origin: "unconfirmed" as const,
    }
    const mention = {
      ...classified("2026-10-26T13:43:00", "Maybe deploy.", "instruction", 0),
      origin: "mention" as const,
    }
    const allowed = {
      ...classified("2026-10-26T13:44:00", "Do not deploy.", "instruction", 0),
      origin: "user" as const,
    }
    const restated = {
      ...classified("2026-10-26T13:45:00", "Do not deploy before review.", "instruction", 0),
      origin: "restated" as const,
    }
    const done = {
      ...classified("2026-10-26T13:46:00", "completed: the deployment script.", "done", 0),
      origin: "material" as const,
      quote: "completed the deployment script",
    }
    const verified = {
      ...classified("2026-10-26T13:47:00", "verified: 122 entries remained.", "verification", 0),
      origin: "mention" as const,
      quote: "122 entries",
    }
    const artifact = {
      ...classified("2026-10-26T13:48:00", "build run id: run-5518204937", "artifact", 0),
      origin: "material" as const,
      quote: "run-5518204937",
    }
    const assistantPending = {
      ...classified(
        "2026-10-26T13:49:00",
        "assistant proposed opening the pull request after confirmation.",
        "pending",
        0,
      ),
      origin: "material" as const,
    }

    const state = taskStateOf([
      corrected,
      unauthorized,
      mention,
      allowed,
      restated,
      done,
      verified,
      artifact,
      assistantPending,
    ])

    expect(state.instructions.map((item) => item.id)).toEqual([allowed.id])
    expect(state.objective).toEqual([])
    expect(state.done.map((item) => item.id)).toEqual([done.id])
    expect(state.verifications.map((item) => item.id)).toEqual([verified.id])
    expect(state.artifacts.map((item) => item.id)).toEqual([artifact.id])
    expect(state.pending.map((item) => item.id)).toEqual([assistantPending.id])
    expect(state.observations.map((item) => item.id)).toEqual([corrected.id, unauthorized.id, mention.id, restated.id])
    expect(state.done[0]?.quote).toBe("completed the deployment script")
  })

  it("keeps a user-grounded instruction as a historical citation before rectification", () => {
    const unverified = {
      ...classified("2026-10-26T13:41:00", "Do not deploy.", "instruction", 0, 0),
      origin: "unverified" as const,
      quote: "do not deploy",
    }

    expect(taskStateOf([unverified]).instructions.map((item) => item.id)).toEqual([unverified.id])
  })

  it("is not classified when every observation is legacy", () => {
    const state = taskStateOf([
      observation("2026-10-26T13:47:00", "One old observation."),
      observation("2026-10-26T13:48:00", "Another old observation."),
    ])

    expect(state.classified).toBe(false)
    expect(state.observations).toHaveLength(2)
  })
})
