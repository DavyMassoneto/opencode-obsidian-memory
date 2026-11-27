import { describe, expect, it } from "vitest"

import { desktopToast, terminalToastVariant } from "#src/opencode"

describe("terminalToastVariant", () => {
  it("shows each level with the terminal's own variant", () => {
    expect(terminalToastVariant("info")).toBe("info")
    expect(terminalToastVariant("warning")).toBe("warning")
    expect(terminalToastVariant("error")).toBe("error")
  })
})

describe("desktopToast", () => {
  it("shows an info notice as a plain toast", () => {
    expect(desktopToast("Memory is set up.", "info")).toStrictEqual({ title: "Memory is set up.", variant: "default" })
  })

  it("names a warning, which the desktop has no variant for", () => {
    expect(desktopToast("Global vault: no problems found.", "warning")).toStrictEqual({
      title: "Warning: Global vault: no problems found.",
      variant: "default",
    })
  })

  it("shows an error with the desktop's error variant", () => {
    expect(desktopToast("Run /memory-setup first.", "error")).toStrictEqual({
      title: "Run /memory-setup first.",
      variant: "error",
    })
  })
})
