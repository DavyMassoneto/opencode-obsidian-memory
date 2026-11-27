import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { readOpenCodeConfigs } from "#src/services"
import { useTempFolder } from "#test-helpers"

const DEFAULTS = { keepTokens: 15000, auto: true }

describe("readOpenCodeConfigs", () => {
  it("reads compaction from a JSONC file with a comment and a trailing comma, and passes over a missing file", async () => {
    const folder = await useTempFolder()
    const path = join(folder, "opencode.jsonc")
    const text = [
      "{",
      "  // the user compacted by hand here",
      '  "compaction": { "keep": { "tokens": 4321 }, "auto": false },',
      "}",
    ].join("\n")
    await writeFile(path, text)

    const read = await readOpenCodeConfigs({ paths: [path, join(folder, "missing.json")] })

    expect(read.problems).toStrictEqual([])
    expect(read.setting).toStrictEqual({ keepTokens: 4321, auto: false, from: path })
  })

  it("keeps the defaults for a document that does not set compaction", async () => {
    const folder = await useTempFolder()
    const path = join(folder, "opencode.json")
    await writeFile(path, JSON.stringify({ model: "omniroute/cc/claude-haiku-5-5" }))

    const read = await readOpenCodeConfigs({ paths: [path] })

    expect(read.problems).toStrictEqual([])
    expect(read.setting).toStrictEqual(DEFAULTS)
  })

  it("reports a file that is not valid JSONC and keeps the defaults", async () => {
    const folder = await useTempFolder()
    const path = join(folder, "opencode.json")
    await writeFile(path, "{ this is not json")

    const read = await readOpenCodeConfigs({ paths: [path] })

    expect(read.setting).toStrictEqual(DEFAULTS)
    expect(read.problems).toHaveLength(1)
    expect(read.problems.at(0)).toContain(path)
  })

  it("reports a compaction value of the wrong type and keeps the defaults", async () => {
    const folder = await useTempFolder()
    const path = join(folder, "opencode.jsonc")
    await writeFile(path, JSON.stringify({ compaction: { keep: { tokens: "many" } } }))

    const read = await readOpenCodeConfigs({ paths: [path] })

    expect(read.setting).toStrictEqual(DEFAULTS)
    expect(read.problems).toHaveLength(1)
    expect(read.problems.at(0)).toContain(path)
  })

  it("lets the last file win, as OpenCode takes the highest document per key", async () => {
    const folder = await useTempFolder()
    const global = join(folder, "global.jsonc")
    const project = join(folder, "project.jsonc")
    await writeFile(global, JSON.stringify({ compaction: { keep: { tokens: 20000 }, auto: false } }))
    await writeFile(project, JSON.stringify({ compaction: { keep: { tokens: 4000 } } }))

    const read = await readOpenCodeConfigs({ paths: [global, project] })

    expect(read.setting).toStrictEqual({ keepTokens: 4000, auto: true, from: project })
  })

  it("reads a project file under a .opencode folder", async () => {
    const folder = await useTempFolder()
    const path = join(folder, ".opencode", "opencode.json")
    await mkdir(join(folder, ".opencode"), { recursive: true })
    await writeFile(path, JSON.stringify({ compaction: { auto: true } }))

    const read = await readOpenCodeConfigs({ paths: [path] })

    expect(read.setting).toStrictEqual({ keepTokens: 15000, auto: true, from: path })
  })
})
