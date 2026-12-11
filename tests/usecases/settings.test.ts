import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { cleanDisk, vaultFixture } from "#test-helpers";
import { Configuration, setupConfig } from "../../src/services/config.ts";
import { VaultSettings } from "../../src/usecases/settings.ts";

afterEach(cleanDisk);

it("refuses create on a populated vault and attach on a missing one without publishing settings", async () => {
  const { root, vault } = await vaultFixture();
  await writeFile(join(vault.root, "user-owned.txt"), "Keep this file.");
  const configuration = new Configuration(join(root, "private"), "linux");
  const settings = new VaultSettings(configuration);
  const config = setupConfig(vault.root, { provider: "p", id: "m" }, { provider: "p", id: "m" });
  await expect(settings.configure(config, undefined, "create")).rejects.toThrow("not empty");
  expect(await readdir(vault.root)).toEqual(["user-owned.txt"]);
  expect(await configuration.read()).toEqual({ config: undefined, revision: undefined });
  await expect(settings.configure({ ...config, global: { vault: join(root, "missing") } }, undefined, "attach")).rejects.toThrow("missing");
});

it("requires explicit confirmation before replacing invalid JSON and preserves a concurrent edit", async () => {
  const { root, vault } = await vaultFixture();
  const configuration = new Configuration(join(root, "private"), "linux");
  await mkdir(configuration.directory);
  await writeFile(configuration.path, "not json");
  const inspected = await configuration.inspect();
  const settings = new VaultSettings(configuration);
  const config = setupConfig(vault.root, { provider: "p", id: "m" }, { provider: "p", id: "m" });
  await expect(settings.configure(config, inspected.revision, "attach")).rejects.toThrow("confirmation");
  expect(await readFile(configuration.path, "utf8")).toBe("not json");
  const saved = await settings.configure(config, inspected.revision, "attach", true);
  expect(saved.config).toEqual(config);
  await writeFile(configuration.path, `${JSON.stringify(config)}\n\n`);
  await expect(settings.configure(config, saved.revision, "attach")).rejects.toThrow("changed");
});

it("creates and repoints a project without moving its original vault or changing an existing folder's name", async () => {
  const { root, vault } = await vaultFixture();
  const configuration = new Configuration(join(root, "private"), "linux");
  const settings = new VaultSettings(configuration);
  await settings.configure(setupConfig(vault.root, { provider: "p", id: "m" }, { provider: "p", id: "m" }), undefined, "attach");
  const folder = join(root, "project");
  const oldVault = join(root, "project-memory");
  await settings.registerProject(folder, "Store", oldVault);
  await writeFile(join(oldVault, "user-owned.txt"), "Original vault stays here.");
  const nextVault = join(root, "new-project-memory");
  const repointed = await settings.registerProject(folder, "Ignored renamed project", nextVault);
  expect(repointed.name).toBe("Store");
  expect((await configuration.read()).config?.projects).toEqual([{ name: "Store", folder, vault: nextVault }]);
  expect(await readFile(join(oldVault, "user-owned.txt"), "utf8")).toBe("Original vault stays here.");
  expect(await readFile(join(nextVault, "index.md"), "utf8")).toContain("# Memory");
});
