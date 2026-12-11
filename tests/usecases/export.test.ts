import { mkdir, readFile, readdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { unzipSync } from "fflate";
import { afterEach, expect, it } from "vitest";
import { cleanDisk, memoryFixture } from "#test-helpers";
import { MemoryExport } from "../../src/usecases/export.ts";

afterEach(cleanDisk);

it("exports exact editable source bytes, archive and Obsidian assets for both real vaults", async () => {
  const { configuration, root, vault, original } = await memoryFixture();
  const projectVault = join(root, "project-memory");
  await mkdir(projectVault);
  const snapshot = await configuration.read();
  if (!snapshot.config) throw new Error("Expected configured memory");
  await configuration.publish({
    ...snapshot.config, projects: [{ name: "Project", folder: join(root, "project"), vault: projectVault }],
  }, snapshot.revision);
  const source = (await readFile(join(vault.root, original.path), "utf8")).replaceAll("\n", "\r\n");
  await writeFile(join(vault.root, original.path), source);
  await mkdir(join(vault.root, "archive"));
  await writeFile(join(vault.root, "archive/history.md"), "Archived user-owned bytes.\r\n");
  await writeFile(join(projectVault, "manual.md"), "Project note without frontmatter is exported, not repaired.\n");
  const exporter = new MemoryExport(configuration, join(root, "project", "src"));
  const path = await exporter.run(join(root, "exports"), "memory.zip");
  const entries = unzipSync(await readFile(path));
  expect(Buffer.from(entries[`global/${original.path}`] ?? []).toString()).toBe(source);
  expect(Buffer.from(entries["global/archive/history.md"] ?? []).toString()).toBe("Archived user-owned bytes.\r\n");
  expect(entries["global/Memory.base"]).toBeDefined();
  expect(entries["global/_templates/rule.md"]).toBeDefined();
  expect(Buffer.from(entries["project/manual.md"] ?? []).toString()).toContain("without frontmatter");
});

it("never overwrites an export collision or writes an archive inside a registered vault", async () => {
  const { configuration, root, vault } = await memoryFixture();
  const exporter = new MemoryExport(configuration, root);
  const path = join(root, "existing.zip");
  await writeFile(path, "An independent export.");
  await expect(exporter.run(root, "existing.zip")).rejects.toThrow();
  expect(await readFile(path, "utf8")).toBe("An independent export.");
  await expect(exporter.run(vault.root, "memory.zip")).rejects.toThrow("outside");
});

it("rejects a destination alias with spaces into a vault without changing that vault", async () => {
  const { configuration, root, vault } = await memoryFixture();
  const alias = join(root, "alias with spaces");
  await symlink(vault.root, alias, process.platform === "win32" ? "junction" : "dir");
  const before = await readdir(vault.root);
  await expect(new MemoryExport(configuration, root).run(alias, "memory.zip")).rejects.toThrow("outside");
  expect(await readdir(vault.root)).toEqual(before);
});

it.each(["file", "dir"] as const)("refuses a %s symlink without exporting foreign bytes or creating a destination", async (kind) => {
  const { configuration, root, vault } = await memoryFixture();
  const external = join(root, "external");
  await mkdir(external);
  await writeFile(join(external, "private.md"), "Not vault content.");
  await symlink(kind === "file" ? join(external, "private.md") : external, join(vault.root, "linked"),
    kind === "file" ? "file" : process.platform === "win32" ? "junction" : "dir");
  const exporter = new MemoryExport(configuration, root);
  await expect(exporter.run(join(root, "exports"), "memory.zip")).rejects.toThrow("symlink");
  await expect(readdir(join(root, "exports"))).rejects.toMatchObject({ code: "ENOENT" });
});
