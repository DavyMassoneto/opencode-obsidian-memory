import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { accessRequestsFor } from "#src/opencode"

const CWD = "C:/project"

describe("accessRequestsFor", () => {
  it("reads the path a file tool names", () => {
    expect(accessRequestsFor("read", { path: "vault/note.md" }, CWD)).toEqual([{ kind: "file", path: "vault/note.md" }])
    expect(accessRequestsFor("write", { path: "vault/note.md" }, CWD)).toEqual([
      { kind: "file", path: "vault/note.md" },
    ])
    expect(accessRequestsFor("edit", { path: "vault/note.md" }, CWD)).toEqual([{ kind: "file", path: "vault/note.md" }])
  })

  it("walks the folder a search tool starts in", () => {
    expect(accessRequestsFor("grep", { pattern: "secret" }, CWD)).toEqual([{ kind: "tree", path: CWD }])
    expect(accessRequestsFor("grep", { pattern: "secret", path: "vault", include: "notes/*.md" }, CWD)).toEqual([
      { kind: "tree", path: "vault" },
      { kind: "tree", path: "notes/" },
      { kind: "tree", path: join("vault", "notes/") },
    ])
    expect(accessRequestsFor("glob", { pattern: "**/*.md", path: "vault" }, CWD)).toEqual([
      { kind: "tree", path: "vault" },
    ])
  })

  it("reads the command a shell call runs", () => {
    expect(accessRequestsFor("shell", { command: "cat vault/note.md" }, CWD)).toEqual([
      { kind: "command", command: "cat vault/note.md" },
    ])
  })

  it("reads every path a patch names", () => {
    const patchText = [
      "*** Begin Patch",
      "*** Add File: vault/added.md",
      "+text",
      "*** Update File: vault/updated.md",
      "*** Move to: vault/moved.md",
      "*** Delete File: vault/deleted.md",
      "*** End Patch",
    ].join("\n")

    expect(accessRequestsFor("patch", { patchText }, CWD)).toEqual([
      { kind: "file", path: "vault/added.md" },
      { kind: "file", path: "vault/updated.md" },
      { kind: "file", path: "vault/moved.md" },
      { kind: "file", path: "vault/deleted.md" },
    ])
  })

  it("asks nothing of tools it does not know", () => {
    expect(accessRequestsFor("webfetch", { url: "https://example.com" }, CWD)).toEqual([])
    expect(accessRequestsFor("read", {}, CWD)).toEqual([])
  })
})
