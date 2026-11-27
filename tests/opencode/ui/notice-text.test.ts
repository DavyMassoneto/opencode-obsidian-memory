import { describe, expect, it } from "vitest"

import { noticeText } from "#src/opencode"

describe("noticeText", () => {
  it("keeps an info notice as it was written", () => {
    expect(noticeText("Memory is set up.", "info")).toBe("Memory is set up.")
  })

  it("names a warning before its message", () => {
    expect(noticeText("Global vault: no problems found.", "warning")).toBe("Warning: Global vault: no problems found.")
  })

  it("names an error before its message", () => {
    expect(noticeText("Run /memory-setup first.", "error")).toBe("Error: Run /memory-setup first.")
  })

  it("names the severity once, before the first line of a longer message", () => {
    expect(noticeText("Invalid notes:\n- tools/Broken.md: id", "warning")).toBe(
      "Warning: Invalid notes:\n- tools/Broken.md: id",
    )
  })
})
