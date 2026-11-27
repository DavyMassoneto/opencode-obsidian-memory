import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { memoryDataPaths, opencodeConfigFolder } from "#src/opencode"

const HOME = "C:/Users/davy"

describe("opencodeConfigFolder", () => {
  it("uses OPENCODE_CONFIG_DIR when it is set", () => {
    const folder = opencodeConfigFolder({
      configDir: "C:/temp/home/.config/opencode",
      configHome: "C:/elsewhere",
      home: HOME,
    })

    expect(folder).toBe("C:/temp/home/.config/opencode")
  })

  it("uses XDG_CONFIG_HOME under opencode when OPENCODE_CONFIG_DIR is absent", () => {
    const folder = opencodeConfigFolder({ configDir: undefined, configHome: "C:/xdg", home: HOME })

    expect(folder).toBe(join("C:/xdg", "opencode"))
  })

  it("falls back to the home configuration folder when XDG_CONFIG_HOME is empty", () => {
    const folder = opencodeConfigFolder({ configDir: undefined, configHome: "", home: HOME })

    expect(folder).toBe(join(HOME, ".config", "opencode"))
  })
})

describe("memoryDataPaths", () => {
  it("keeps the config, the index and the model cache in one folder inside opencode's", () => {
    const paths = memoryDataPaths({ configDir: "C:/temp/opencode", configHome: undefined, home: HOME })
    const dataFolder = join("C:/temp/opencode", "opencode-obsidian-memory")

    expect(paths).toEqual({
      dataFolder,
      configPath: join(dataFolder, "config.json"),
      indexPath: join(dataFolder, "index"),
      modelCachePath: join(dataFolder, "models"),
    })
  })
})
