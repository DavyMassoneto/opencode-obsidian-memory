import { mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { cleanDisk, vaultFixture } from "#test-helpers";
import { ImportSource } from "../../src/services/import-source.ts";

afterEach(cleanDisk);

it("reads every UTF-8 source without changing original bytes and detects later edits", async () => {
  const { root } = await vaultFixture();
  const folder = join(root, ".memory");
  await mkdir(join(folder, "branches"), { recursive: true });
  const first = "Prior memory with accents: ação.\r\n";
  await writeFile(join(folder, "observations.md"), first);
  await writeFile(join(folder, "branches", "records.json"), '{"text":"Historical record"}\n');
  const source = new ImportSource(folder);
  const files = await source.read();
  expect(files.map((file) => file.path)).toEqual(["branches/records.json", "observations.md"]);
  expect(files[1]?.text).toBe(first);
  expect(await readFile(join(folder, "observations.md"), "utf8")).toBe(first);
  const snapshot = files[1];
  if (!snapshot) throw new Error("Expected the source snapshot");
  await source.verify(snapshot);
  await writeFile(join(folder, snapshot.path), "A changed historical record.");
  await expect(source.verify(snapshot)).rejects.toThrow("changed");
});

it("returns no source for a missing directory but refuses symlinks and malformed UTF-8", async () => {
  const { root } = await vaultFixture();
  const source = new ImportSource(join(root, ".memory"));
  expect(await source.read()).toEqual([]);
  await mkdir(source.root);
  await writeFile(join(source.root, "binary"), Uint8Array.of(0xc3, 0x28));
  await expect(source.read()).rejects.toThrow("UTF-8");
  const linked = new ImportSource(join(root, "linked"));
  await symlink(source.root, linked.root, process.platform === "win32" ? "junction" : "dir");
  await expect(linked.read()).rejects.toThrow("symlink");
});
