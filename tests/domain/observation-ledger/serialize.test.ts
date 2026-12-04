import { describe, expect, it } from "vitest"

import { observerTextPages } from "#src/domain"
import {
  assistantPartsRecord,
  assistantRecord,
  branchSummaryRecord,
  customMessageRecord,
  observationsRecord,
  shellRecord,
  toolCallPart,
  toolResultRecord,
  userRecord,
  withoutTime,
} from "#test-helpers"

describe("observerTextPages", () => {
  it("each source entry is labelled with its id and rendered with its role and local minute", () => {
    const records = [userRecord("1", "hi", 1), assistantRecord("2", "hello", 2)]

    expect(observerTextPages(records, { fromId: "1", coversUpToId: "2" }, 100)).toEqual([
      "[Source entry id: 1]\n[User @ 2026-10-26 13:35]: hi\n\n[Source entry id: 2]\n[Assistant @ 2026-10-26 13:35]: hello",
    ])
  })

  it("a tool call renders as its name with its JSON arguments, and an assistant with only tool calls still renders", () => {
    const records = [
      assistantPartsRecord("1", [{ kind: "text", text: "reading" }, toolCallPart('read({"path":"a.md"})')], 5),
      assistantPartsRecord("2", [toolCallPart('ls({"path":"."})')], 3),
    ]

    expect(observerTextPages(records, { fromId: "1", coversUpToId: "2" }, 100)).toEqual([
      '[Source entry id: 1]\n[Assistant @ 2026-10-26 13:35]: reading\n[read({"path":"a.md"})]\n\n[Source entry id: 2]\n[Assistant @ 2026-10-26 13:35]: [ls({"path":"."})]',
    ])
  })

  it("a tool result names its tool, a shell command shows command and output, custom messages name their type", () => {
    const records = [
      toolResultRecord("1", "read", "file text", 2),
      shellRecord("2", "ls\na.md", 2),
      customMessageRecord("3", "note", "custom text", 2),
      branchSummaryRecord("4", "summary text", 2),
    ]

    expect(observerTextPages(records, { fromId: "1", coversUpToId: "4" }, 100)).toEqual([
      [
        "[Source entry id: 1]\n[Tool result for read @ 2026-10-26 13:35]: file text",
        "[Source entry id: 2]\n[Shell command @ 2026-10-26 13:35]: ls\na.md",
        "[Source entry id: 3]\n[Custom (note) @ 2026-10-26 13:35]: custom text",
        "[Source entry id: 4]\n[Branch summary @ ????-??-?? ??:??]: summary text",
      ].join("\n\n"),
    ])
  })

  it("an entry without a time shows question marks", () => {
    const records = [withoutTime(userRecord("1", "hi", 1))]

    expect(observerTextPages(records, { fromId: "1", coversUpToId: "1" }, 100)).toEqual([
      "[Source entry id: 1]\n[User @ ????-??-?? ??:??]: hi",
    ])
  })

  it("every part of an oversized tool result reaches the observer, under its original identity and in order", () => {
    const output = `${"compiler output\n".repeat(12)}Built dist/Orchid-9.4.zip; verified checksum 97FCB.`
    const records = [toolResultRecord("m#call", "shell", output, 60)]
    const pages = observerTextPages(records, { fromId: "m#call", coversUpToId: "m#call" }, 24)

    expect(pages.length).toBeGreaterThan(1)
    const bodies = pages.map((page, index) => {
      const header = `[Source entry id: m#call]\n[Source page ${index + 1} of ${pages.length}]\n[Tool result for shell @ 2026-10-26 13:35]: `
      expect(page.startsWith(header)).toBe(true)
      return page.slice(header.length)
    })
    expect(bodies.every((body) => body.length > 0 && body.length <= 96)).toBe(true)
    expect(bodies.join("")).toBe(output)
    expect(pages.at(-1)).toContain("dist/Orchid-9.4.zip")
  })

  it("a page boundary never separates the two halves of a Unicode code point", () => {
    const text = "abc🌎def"
    const pages = observerTextPages([userRecord("m", text, 2)], { fromId: "m", coversUpToId: "m" }, 1)
    const bodies = pages.map((page) => page.split("]: ").at(-1))
    expect(bodies.join("")).toBe(text)
    expect(bodies.every((body) => body?.isWellFormed())).toBe(true)
  })

  it("keeps a verification sentence on one page when the word boundary would divide its count from the outcome", () => {
    const result = "All 312 integration checks finished with no failures. "
    const text = `The project stores each result at checks/run.log. ${result}Next, notify the owner.`
    const pages = observerTextPages([userRecord("m", text, 35)], { fromId: "m", coversUpToId: "m" }, 19)
    expect(pages.some((page) => page.includes(result.trim()))).toBe(true)
    expect(pages.map((page) => page.slice(page.indexOf("]: ") + 3)).join("")).toBe(text)
  })

  it("only the entries inside the range are rendered, and empty bodies are skipped", () => {
    const records = [
      userRecord("1", "before", 1),
      userRecord("2", "inside", 1),
      observationsRecord("3", "1", "1", []),
      assistantRecord("4", "", 0),
      assistantRecord("5", "also inside", 1),
      userRecord("6", "after", 1),
    ]

    expect(observerTextPages(records, { fromId: "2", coversUpToId: "5" }, 100)).toEqual([
      "[Source entry id: 2]\n[User @ 2026-10-26 13:35]: inside\n\n[Source entry id: 5]\n[Assistant @ 2026-10-26 13:35]: also inside",
    ])
  })
})
