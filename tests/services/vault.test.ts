import { mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanDisk, exampleNote as note, vaultFixture as fixture } from "#test-helpers";

afterEach(cleanDisk);

describe("vault publications on real disk", () => {
  it("creates a nested note and reads its complete content back", async () => {
    const { vault } = await fixture();
    const saved = await vault.create("tools/Use pnpm.md", note);
    expect(saved.note).toEqual(note);
    expect(await readFile(join(vault.root, saved.path), "utf8")).toContain("Use pnpm.");
  });

  it("never overwrites an existing publication", async () => {
    const { vault } = await fixture();
    await vault.create("Use pnpm.md", note);
    await expect(vault.create("Use pnpm.md", { ...note, body: "Overwrite" })).rejects.toThrow();
    expect((await vault.get("Use pnpm.md")).note.body).toBe("Use pnpm.");
  });

  it("refuses stale updates after the user edits the Markdown", async () => {
    const { vault } = await fixture();
    const snapshot = await vault.create("Use pnpm.md", note);
    const path = join(vault.root, snapshot.path);
    await writeFile(path, (await readFile(path, "utf8")).replace("Use pnpm.", "User correction."));
    await expect(vault.update(snapshot, { ...note, body: "Agent correction." })).rejects.toThrow("changed");
    expect((await vault.get(snapshot.path)).note.body).toBe("User correction.");
  });

  it("refuses traversal without reading or writing outside the vault", async () => {
    const { root, vault } = await fixture();
    await writeFile(join(root, "outside.md"), "Original");
    await expect(vault.create("../outside.md", note)).rejects.toThrow();
    await expect(vault.get("../outside.md")).rejects.toThrow();
    expect(await readFile(join(root, "outside.md"), "utf8")).toBe("Original");
  });

  it("refuses a symlink folder escaping the vault", async () => {
    const { root, vault } = await fixture();
    await mkdir(join(root, "outside"));
    await symlink(join(root, "outside"), join(vault.root, "escape"));
    await expect(vault.create("escape/Use pnpm.md", note)).rejects.toThrow("symlink");
  });

  it("allows only one concurrent publication from the same revision", async () => {
    const { vault } = await fixture();
    const snapshot = await vault.create("Use pnpm.md", note);
    const results = await Promise.allSettled([
      vault.update(snapshot, { ...note, body: "First update." }),
      vault.update(snapshot, { ...note, body: "Second update." }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(["First update.", "Second update."]).toContain((await vault.get(snapshot.path)).note.body);
  });

  it("does not permit changing the durable identity", async () => {
    const { vault } = await fixture();
    const snapshot = await vault.create("Use pnpm.md", note);
    await expect(vault.update(snapshot, {
      ...note, metadata: { ...note.metadata, id: "01JABCDE7XKQ2M9V3RTN8WPZ5G" },
    })).rejects.toThrow("identity");
    expect((await vault.get(snapshot.path)).note.metadata.id).toBe(note.metadata.id);
  });

  it("archives with date, preserves the topic and leaves active search", async () => {
    const { vault } = await fixture();
    const snapshot = await vault.create("tools/Use pnpm.md", note);
    const archived = await vault.archive(snapshot, "2026-12-07");
    expect(archived.path).toBe("archive/tools/Use pnpm.md");
    expect(archived.note.metadata.archived).toBe("2026-12-07");
    expect(archived.note.body).toBe(note.body);
    expect(await vault.list()).toEqual([]);
    await expect(vault.get(snapshot.path)).rejects.toThrow();
  });

  it("never reuses a divergent archive destination", async () => {
    const { vault } = await fixture();
    const snapshot = await vault.create("Use pnpm.md", note);
    await vault.create("archive/Use pnpm.md", { ...note, body: "Earlier archive." });
    await expect(vault.archive(snapshot, "2026-12-07")).rejects.toThrow();
    expect((await vault.get(snapshot.path)).note.body).toBe(note.body);
    expect((await vault.get("archive/Use pnpm.md")).note.body).toBe("Earlier archive.");
  });

  it("does not remove an original changed after it was selected for archive", async () => {
    const { vault } = await fixture();
    const snapshot = await vault.create("Use pnpm.md", note);
    await vault.update(snapshot, { ...note, body: "Keep this user edit." });
    await expect(vault.archive(snapshot, "2026-12-07")).rejects.toThrow("changed");
    expect((await vault.get(snapshot.path)).note.body).toBe("Keep this user edit.");
  });

  it("reports manual blank/invalid notes, copied IDs and temporary files without deleting their contents", async () => {
    const { vault } = await fixture();
    await vault.create("Original.md", note);
    await vault.create("Copied.md", note);
    await writeFile(join(vault.root, "Blank.md"), "Manually edited prose.");
    await writeFile(join(vault.root, "Invalid.md"), "---\nid: wrong\n---\nKeep invalid metadata for repair.\n");
    await writeFile(join(vault.root, "unfinished.tmp"), "Unfinished publication evidence.");
    const report = await vault.inspect();
    expect(report.notes.map((entry) => entry.path)).toEqual(["Copied.md", "Original.md"]);
    expect(report.problems).toContainEqual(expect.objectContaining({ path: "Blank.md", kind: "blank" }));
    expect(report.problems).toContainEqual(expect.objectContaining({ path: "Invalid.md", kind: "invalid" }));
    expect(report.problems).toContainEqual(expect.objectContaining({ kind: "duplicate-id" }));
    expect(report.problems).toContainEqual(expect.objectContaining({ path: "unfinished.tmp", kind: "temporary" }));
    expect(await readFile(join(vault.root, "Blank.md"), "utf8")).toBe("Manually edited prose.");
    expect(await readFile(join(vault.root, "unfinished.tmp"), "utf8")).toBe("Unfinished publication evidence.");
  });

  it("does not overwrite a blank note edited while its completion questions were open", async () => {
    const { vault } = await fixture();
    const path = join(vault.root, "Manual.md");
    await writeFile(path, "First manual version.");
    const snapshot = await vault.blank("Manual.md");
    await writeFile(path, "A newer manual version.");
    await expect(vault.completeBlank(snapshot, note)).rejects.toThrow("changed");
    expect(await readFile(path, "utf8")).toBe("A newer manual version.");
  });
});
