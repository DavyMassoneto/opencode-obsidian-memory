import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { cleanDisk, memoryFixture } from "#test-helpers";
import { MemoryImport } from "../../src/usecases/import.ts";

afterEach(cleanDisk);

it("pages the complete historical source as attachment evidence and publishes only validated proposals", async () => {
  const { configuration, root, vault } = await memoryFixture();
  await mkdir(join(root, ".memory"));
  const text = "Historical record: use npm for packages.\n" + "Prior context. ".repeat(30) + "Final evidence: keep source files.";
  await writeFile(join(root, ".memory", "prior.md"), text);
  const importer = new MemoryImport(configuration, root);
  const pages = await importer.prepare(80);
  expect(pages.map((batch) => batch.page.text).join("")).toBe(text);
  expect(pages.every((batch) => batch.page.source.origin === "attachment" && batch.page.source.role === "tool")).toBe(true);
  const batch = pages[0];
  if (!batch) throw new Error("Expected an import page");
  const published = await importer.publish(batch, JSON.stringify({ notes: [{
    vault: "global", folder: "Imported", statement: "Use npm for packages", type: "rule",
    body: "Use npm for packages.", quote: "use npm for packages.",
  }] }));
  expect(published).toHaveLength(1);
  expect(await readFile(join(vault.root, "Imported/Use npm for packages.md"), "utf8")).toContain("Use npm for packages.");
  expect(await readFile(join(root, ".memory", "prior.md"), "utf8")).toBe(text);
});

it("rejects foreign citations and changed sources before creating any note", async () => {
  const { configuration, root, vault } = await memoryFixture();
  await mkdir(join(root, ".memory"));
  await writeFile(join(root, ".memory", "prior.md"), "An original historical source.");
  const importer = new MemoryImport(configuration, root);
  const [batch] = await importer.prepare(100);
  if (!batch) throw new Error("Expected an import page");
  const note = { vault: "global", folder: "", statement: "Imported fact", type: "fact", body: "A historical fact.", quote: "not in this source" };
  await expect(importer.publish(batch, JSON.stringify({ notes: [note] }))).rejects.toThrow("quote");
  await writeFile(join(root, ".memory", "prior.md"), "A changed historical source.");
  await expect(importer.publish(batch, JSON.stringify({ notes: [{ ...note, quote: "historical source" }] }))).rejects.toThrow("changed");
  await expect(readFile(join(vault.root, "Imported fact.md"))).rejects.toMatchObject({ code: "ENOENT" });
});

it("refuses a stale configuration and a project proposal without a registered project", async () => {
  const { configuration, root, vault } = await memoryFixture();
  await mkdir(join(root, ".memory"));
  await writeFile(join(root, ".memory", "prior.md"), "A historical source.");
  const importer = new MemoryImport(configuration, root);
  const [batch] = await importer.prepare(100);
  if (!batch) throw new Error("Expected an import page");
  const note = { vault: "project", folder: "", statement: "Imported fact", type: "fact", body: "A historical fact.", quote: "historical source" };
  await expect(importer.publish(batch, JSON.stringify({ notes: [note] }))).rejects.toThrow("project");
  const snapshot = await configuration.read();
  if (!snapshot.config) throw new Error("Expected a configured vault");
  await configuration.publish({ ...snapshot.config, limits: { ...snapshot.config.limits, maxBodyChars: 200 } }, snapshot.revision);
  await expect(importer.publish(batch, JSON.stringify({ notes: [{ ...note, vault: "global" }] }))).rejects.toThrow("Configuration changed");
  await expect(readFile(join(vault.root, "Imported fact.md"))).rejects.toMatchObject({ code: "ENOENT" });
});

it("does not accept an edited page as evidence of a proposal", async () => {
  const { configuration, root, vault } = await memoryFixture();
  await mkdir(join(root, ".memory"));
  await writeFile(join(root, ".memory", "prior.md"), "The real historical source.");
  const importer = new MemoryImport(configuration, root);
  const [batch] = await importer.prepare(100);
  if (!batch) throw new Error("Expected an import page");
  batch.page.text = "Invented evidence.";
  const note = { vault: "global", folder: "", statement: "Invented fact", type: "fact", body: "An invented fact.", quote: "Invented evidence." };
  await expect(importer.publish(batch, JSON.stringify({ notes: [note] }))).rejects.toThrow("page");
  await expect(readFile(join(vault.root, "Invented fact.md"))).rejects.toMatchObject({ code: "ENOENT" });
});
