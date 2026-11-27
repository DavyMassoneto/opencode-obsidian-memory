import { join, parse } from "node:path"

import { describe, expect, it } from "vitest"

import { ancestorFolders, opencodeConfigFiles } from "#src/opencode"
import { useTempFolder } from "#test-helpers"

describe("opencodeConfigFiles", () => {
  it("lists the global files, the explicit file, then the project files from the outermost folder down", () => {
    const outer = join("a")
    const inner = join("a", "b")
    const files = opencodeConfigFiles({
      globalFolder: join("g"),
      explicitFile: join("x", "custom.json"),
      folders: [outer, inner],
    })

    expect(files).toStrictEqual([
      join("g", "opencode.json"),
      join("g", "opencode.jsonc"),
      join("x", "custom.json"),
      join(outer, "opencode.json"),
      join(outer, "opencode.jsonc"),
      join(inner, "opencode.json"),
      join(inner, "opencode.jsonc"),
      join(outer, ".opencode", "opencode.json"),
      join(outer, ".opencode", "opencode.jsonc"),
      join(inner, ".opencode", "opencode.json"),
      join(inner, ".opencode", "opencode.jsonc"),
    ])
  })

  it("leaves the explicit file out when it is not set and does not repeat the global folder", () => {
    const globalFolder = join("g")
    const files = opencodeConfigFiles({
      globalFolder,
      folders: [globalFolder, join(globalFolder, "project")],
    })

    expect(files).toStrictEqual([
      join(globalFolder, "opencode.json"),
      join(globalFolder, "opencode.jsonc"),
      join(globalFolder, "project", "opencode.json"),
      join(globalFolder, "project", "opencode.jsonc"),
      join(globalFolder, "project", ".opencode", "opencode.json"),
      join(globalFolder, "project", ".opencode", "opencode.jsonc"),
    ])
  })
})

describe("ancestorFolders", () => {
  it("goes from the filesystem root down to the folder", async () => {
    const folder = await useTempFolder()
    const inner = join(folder, "inner")
    const folders = ancestorFolders(inner)

    expect(folders.at(-1)).toBe(inner)
    expect(folders.at(-2)).toBe(folder)
    expect(folders.at(0)).toBe(parse(inner).root)
  })
})
