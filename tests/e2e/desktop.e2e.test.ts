import { access, readFile } from "node:fs/promises"
import { basename, join } from "node:path"

import Type from "typebox"
import { Value } from "typebox/value"
import { expect, test } from "vitest"

import { renderVaultAssets } from "#src/domain"
import { desktopAvailable, runDesktopScenario } from "#test-helpers"

const ProjectSchema = Type.Object(
  {
    name: Type.String(),
    folder: Type.String(),
    vault: Type.String(),
  },
  { additionalProperties: true },
)

const MemoryConfigSchema = Type.Object(
  {
    global: Type.Object({ vault: Type.String() }, { additionalProperties: true }),
    projects: Type.Array(ProjectSchema),
  },
  { additionalProperties: true },
)

test.skipIf(!desktopAvailable())(
  "the desktop dialogs of /memory-init are answered on a private desktop, its notices and the observer status show in the app and the vault lands on disk",
  async () => {
    const scenario = await runDesktopScenario()
    const steps = scenario.results.map((result) => result.step)
    expect(steps).toContain("hidden")
    expect(steps).toContain("isolation")
    expect(steps).toContain("opened")
    expect(steps).toContain("dialog")
    expect(steps).toContain("typed")
    expect(steps).toContain("toast")
    expect(steps).toContain("warning")
    expect(steps).toContain("status")
    expect(steps).toContain("observer")
    expect(steps.at(-1)).toBe("closed")

    const hidden = scenario.results.find((result) => result.step === "hidden")
    expect(hidden?.defaultWindows).toBe(0)

    const isolation = scenario.results.find((result) => result.step === "isolation")
    expect(isolation?.sessions).toBe(0)

    const dialog = scenario.results.find((result) => result.step === "dialog")
    expect(dialog?.title).toBe("Project name (empty keeps the suggested one)")

    const toast = scenario.results.find((result) => result.step === "toast")
    expect(toast?.name?.startsWith(`Project registered: ${basename(scenario.project)}`)).toBe(true)

    const warning = scenario.results.find((result) => result.step === "warning")
    expect(warning?.found).toBe(true)
    expect(warning?.name?.startsWith("Warning: ")).toBe(true)

    const status = scenario.results.find((result) => result.step === "status")
    expect(status?.found).toBe(true)
    expect(status?.name).toBe("memory: observing")

    const observer = scenario.results.find((result) => result.step === "observer")
    expect(observer?.found, JSON.stringify(scenario.results)).toBe(true)
    expect(observer?.name?.startsWith("Memory observer started:")).toBe(true)

    const config = JSON.parse(await readFile(scenario.configPath, "utf8"))
    if (!Value.Check(MemoryConfigSchema, config)) {
      throw new Error(`the config is unreadable: ${JSON.stringify(config)}`)
    }
    const [project] = config.projects
    if (!project) throw new Error("the init registered no project")
    expect(config.projects).toHaveLength(1)
    expect(project.name).toBe(basename(scenario.project))
    expect(project.folder).toBe(scenario.project)
    expect(project.vault).toBe(scenario.vault)
    for (const asset of renderVaultAssets()) {
      const path = join(scenario.vault, asset.path)
      await access(path)
      expect(await readFile(path, "utf8")).toBe(asset.content)
    }
  },
)
