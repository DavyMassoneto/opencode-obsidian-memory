import { describe, expect, it } from "vitest"

import { ANSWER_TIMEOUT_MS, UiRegistry } from "#src/opencode"

describe("UiRegistry", () => {
  it("picks the part that reported most recently for the same session", () => {
    const registry = new UiRegistry()
    registry.hello({ client: "tui", instance: "tui-1", sessionID: "ses_a" })
    registry.hello({ client: "gui", instance: "gui-1", sessionID: "ses_a" })

    expect(registry.targetFor("ses_a")?.instance).toBe("gui-1")
  })

  it("reports nothing for a session no part announced", () => {
    const registry = new UiRegistry()
    registry.hello({ client: "tui", instance: "tui-1", sessionID: "ses_a" })

    expect(registry.targetFor("ses_b")).toBeNull()
    expect(registry.has("ses_b")).toBe(false)
  })

  it("hands a pending answer to the waiter once", () => {
    const registry = new UiRegistry()
    const waiting = registry.wait("req_1", ANSWER_TIMEOUT_MS)

    expect(registry.answer("req_1", "Work")).toBe(true)
    expect(registry.answer("req_1", "Personal")).toBe(false)
    return expect(waiting).resolves.toBe("Work")
  })

  it("answers null when the part never replies", async () => {
    const registry = new UiRegistry()
    const waiting = registry.wait("req_2", 5)

    await expect(waiting).resolves.toBeNull()
    expect(registry.answer("req_2", "Work")).toBe(false)
  })
})
