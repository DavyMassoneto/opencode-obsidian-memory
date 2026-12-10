import { readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanDisk, vaultFixture } from "#test-helpers";
import { Configuration, setupConfig } from "../../src/services/config.ts";

afterEach(cleanDisk);

describe("configuration publication", () => {
  it("reads an absent configuration without creating a file and publishes all defaults", async () => {
    const { root, vault } = await vaultFixture();
    const repository = new Configuration(join(root, "private"), "linux");
    expect(await repository.read()).toEqual({ config: undefined, revision: undefined });
    const config = setupConfig(vault.root, { provider: "p", id: "m" }, { provider: "p", id: "m" });
    const saved = await repository.publish(config, undefined);
    expect(saved.config).toEqual(config);
    expect(JSON.parse(await readFile(repository.path, "utf8"))).toEqual(config);
  });

  it("does not overwrite a concurrent user edit", async () => {
    const { root, vault } = await vaultFixture();
    const repository = new Configuration(join(root, "private"), "linux");
    const config = setupConfig(vault.root, { provider: "p", id: "m" }, { provider: "p", id: "m" });
    const snapshot = await repository.publish(config, undefined);
    const userVersion = `${JSON.stringify({ ...config, context: { budgetChars: 9000 } }, null, 2)}\n`;
    await writeFile(repository.path, userVersion);
    await expect(repository.publish({ ...config, context: { budgetChars: 100 } }, snapshot.revision)).rejects.toThrow("changed");
    expect(await readFile(repository.path, "utf8")).toBe(userVersion);
  });

  it("does not replace a file created after an absent snapshot", async () => {
    const { root, vault } = await vaultFixture();
    const repository = new Configuration(join(root, "private"), "linux");
    const config = setupConfig(vault.root, { provider: "p", id: "m" }, { provider: "p", id: "m" });
    await repository.publish(config, undefined);
    await expect(repository.publish(config, undefined)).rejects.toThrow("changed");
  });

  it("refuses equal and nested vaults reached through a real ancestor symlink", async () => {
    const { root, vault } = await vaultFixture();
    await symlink(root, join(root, "alias"), "junction");
    const repository = new Configuration(join(root, "private"), "linux");
    const config = setupConfig(vault.root, { provider: "p", id: "m" }, { provider: "p", id: "m" });
    config.projects = [{ name: "aliased", folder: join(root, "project"), vault: join(root, "alias", "vault") }];
    await expect(repository.publish(config, undefined)).rejects.toThrow("overlap");
    config.projects[0] = { name: "aliased", folder: join(root, "project"), vault: join(root, "alias", "vault", "nested") };
    await expect(repository.publish(config, undefined)).rejects.toThrow("overlap");
    await expect(readFile(repository.path, "utf8")).rejects.toThrow();
  });

  it("checks physical config and index placement on publication and every read", async () => {
    const { root, vault } = await vaultFixture();
    const config = setupConfig(vault.root, { provider: "p", id: "m" }, { provider: "p", id: "m" });
    await symlink(vault.root, join(root, "private-alias"), "junction");
    const repository = new Configuration(join(root, "private-alias", "plugin"), "linux");
    await expect(repository.publish(config, undefined)).rejects.toThrow("outside");
    const separate = new Configuration(join(root, "private"), "linux");
    await separate.publish(config, undefined);
    await symlink(vault.root, join(root, "vault-alias"), "junction");
    await writeFile(separate.path, JSON.stringify({
      ...config, projects: [{ name: "duplicate", folder: root, vault: join(root, "vault-alias") }],
    }));
    await expect(separate.read()).rejects.toThrow("overlap");
  });

  it("refuses an index directory physically redirected into the vault", async () => {
    const { root, vault } = await vaultFixture();
    const config = setupConfig(vault.root, { provider: "p", id: "m" }, { provider: "p", id: "m" });
    const repository = new Configuration(join(root, "private"), "linux");
    await repository.publish(config, undefined);
    await symlink(vault.root, join(repository.directory, "index"), "junction");
    await expect(repository.read()).rejects.toThrow("outside");
  });

  it("inspects invalid settings separately and retains independently valid groups without rewriting", async () => {
    const { root, vault } = await vaultFixture();
    const repository = new Configuration(join(root, "private"), "linux");
    const config = setupConfig(vault.root, { provider: "p", id: "m" }, { provider: "p", id: "m" });
    await repository.publish(config, undefined);
    const original = JSON.stringify({ ...config, observer: { ...config.observer, concurrency: 0 }, unknownSecret: "must-not-be-retained" });
    await writeFile(repository.path, original);
    await expect(repository.read()).rejects.toThrow();
    const inspection = await repository.inspect();
    expect(inspection.kind).toBe("invalid");
    if (inspection.kind !== "invalid") throw new Error("Expected invalid settings");
    expect(inspection.retained.global).toEqual(config.global);
    expect(inspection.retained.limits).toEqual(config.limits);
    expect(inspection.retained.observer?.model).toEqual(config.observer.model);
    expect(inspection.retained.observer?.concurrency).toBe(4);
    expect(inspection.retained).not.toHaveProperty("unknownSecret");
    expect(await readFile(repository.path, "utf8")).toBe(original);
  });
});
