import { readFile, readdir, symlink, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanDisk, vaultFixture } from "#test-helpers";
import { Configuration, setupConfig } from "../../src/services/config.ts";
import { MemoryNotes } from "../../src/usecases/notes.ts";

afterEach(cleanDisk);

describe("memory lifecycle", () => {
  it("saves, finds, updates and replaces a real note with linked history", async () => {
    const { root, vault } = await vaultFixture();
    const configuration = new Configuration(join(root, "private"), "linux");
    await configuration.publish(setupConfig(vault.root, { provider: "p", id: "m" }, { provider: "p", id: "m" }), undefined);
    const memory = new MemoryNotes(configuration, join(root, "project"));
    const original = await memory.add({
      vault: "global", folder: "tools", statement: "Use npm", type: "rule", body: "Use npm for packages.", dontForget: true,
    });
    expect((await memory.search("packages", "both"))[0]?.path).toBe(original.path);
    await memory.update("global", original.path, { dontForget: false, body: "Use npm for this old project." });
    const updated = await memory.get("global", original.path);
    expect(updated).toMatchObject({ note: { metadata: { id: original.note.metadata.id } } });
    if (!("note" in updated)) throw new Error("Expected a note");
    expect(updated.note.metadata).not.toHaveProperty("dontForget");
    expect(await readFile(join(vault.root, original.path), "utf8")).toContain("this old project");
    const { predecessor, successor } = await memory.succeed("global", original.path, {
      folder: "tools", statement: "Use pnpm", type: "rule", body: "Use pnpm for packages.",
    });
    expect(predecessor.note.metadata.replacedBy).toBe("[[tools/Use pnpm]]");
    expect(successor.note.metadata.replaces).toBe("[[archive/tools/Use npm]]");
    expect(successor.note.metadata.id).not.toBe(original.note.metadata.id);
    expect(await readFile(join(vault.root, predecessor.path), "utf8")).toContain("this old project");
    expect((await memory.search("packages", "global")).map((hit) => hit.path)).toEqual([successor.path]);
    await memory.archive("global", successor.path);
    expect(await memory.search("packages", "global")).toEqual([]);
  });

  it("refuses overlong notes instead of silently truncating instructions", async () => {
    const { root, vault } = await vaultFixture();
    const configuration = new Configuration(join(root, "private"), "linux");
    const config = setupConfig(vault.root, { provider: "p", id: "m" }, { provider: "p", id: "m" });
    config.limits.maxBodyChars = 10;
    await configuration.publish(config, undefined);
    const memory = new MemoryNotes(configuration, root);
    await expect(memory.add({
      vault: "global", folder: "", statement: "Keep everything", type: "rule", body: "Never truncate this instruction.",
    })).rejects.toThrow("maxBodyChars");
    expect(await vault.list()).toEqual([]);
    const saved = await memory.add({
      vault: "global", folder: "", statement: "Use pnpm", type: "rule", body: "Use pnpm.",
    });
    await expect(memory.update("global", saved.path, { body: "Never truncate this instruction." })).rejects.toThrow("maxBodyChars");
    expect(await memory.get("global", saved.path)).toMatchObject({ note: { body: "Use pnpm." } });
    await expect(memory.succeed("global", saved.path, {
      folder: "", statement: "Use another package manager", type: "rule", body: "Never truncate this instruction.",
    })).rejects.toThrow("maxBodyChars");
    expect((await vault.list()).map((entry) => entry.path)).toEqual([saved.path]);
  });

  it("guards direct paths and real symlink aliases before file tools run", async () => {
    const { root, vault } = await vaultFixture();
    const configuration = new Configuration(join(root, "private"), "linux");
    await configuration.publish(setupConfig(vault.root, { provider: "p", id: "m" }, { provider: "p", id: "m" }), undefined);
    const memory = new MemoryNotes(configuration, root);
    await memory.add({ vault: "global", folder: "", statement: "Use pnpm", type: "rule", body: "Use pnpm." });
    await expect(memory.guard("read", { path: join(vault.root, "Use pnpm.md") })).rejects.toThrow("memory_get");
    await symlink(vault.root, join(root, "alias"), "junction");
    await expect(memory.guard("read", { path: join(root, "alias", "Use pnpm.md") })).rejects.toThrow("memory_get");
    await expect(memory.guard("shell", { command: "cat alias/*.md" })).rejects.toThrow("memory_get");
    expect((await vault.get("Use pnpm.md")).note.body).toBe("Use pnpm.");
  });

  it("creates Obsidian assets and reads root and nested folder indexes through memory_get", async () => {
    const { root, vault } = await vaultFixture();
    const configuration = new Configuration(join(root, "private"), "linux");
    await configuration.publish(setupConfig(vault.root, { provider: "p", id: "m" }, { provider: "p", id: "m" }), undefined);
    const memory = new MemoryNotes(configuration, root);
    await memory.add({ vault: "global", folder: "tools/packages", statement: "Use pnpm", type: "rule", body: "Details are read with memory_get.", dontForget: true });
    const rootIndex = await readFile(join(vault.root, "index.md"), "utf8");
    const topicIndex = await readFile(join(vault.root, "tools/packages/index.md"), "utf8");
    expect(rootIndex).toContain("[[tools/index|tools]]");
    expect(topicIndex).toContain("[[tools/packages/Use pnpm|Use pnpm]]");
    expect(topicIndex).toContain("rule");
    expect(topicIndex).toContain("don't forget");
    expect(topicIndex).not.toContain("Details are read");
    expect(await memory.get("global", "")).toMatchObject({ path: "index.md", content: rootIndex });
    expect(await memory.get("global", "tools/packages")).toMatchObject({ path: "tools/packages/index.md", content: topicIndex });
    await expect(memory.get("global", "../outside")).rejects.toThrow("Unsafe");
    expect(await readdir(join(vault.root, "_templates"))).toHaveLength(12);
    expect(await readFile(join(vault.root, "_templates", "rule.md"), "utf8")).toContain("type: rule");
    expect(await readFile(join(vault.root, "Memory.base"), "utf8")).toContain("filters:");
    await memory.archive("global", "tools/packages/Use pnpm.md");
    expect(await readFile(join(vault.root, "tools/packages/index.md"), "utf8")).not.toContain("Use pnpm");
  });

  it("preserves a user-edited generated index and existing templates", async () => {
    const { root, vault } = await vaultFixture();
    const configuration = new Configuration(join(root, "private"), "linux");
    await configuration.publish(setupConfig(vault.root, { provider: "p", id: "m" }, { provider: "p", id: "m" }), undefined);
    const memory = new MemoryNotes(configuration, root);
    await memory.add({ vault: "global", folder: "", statement: "Use pnpm", type: "rule", body: "Use pnpm." });
    await writeFile(join(vault.root, "index.md"), "# My manually maintained index\n");
    await writeFile(join(vault.root, "_templates/rule.md"), "My rule template\n");
    await memory.add({ vault: "global", folder: "", statement: "Use short summaries", type: "rule", body: "Keep summaries short." });
    expect(await readFile(join(vault.root, "index.md"), "utf8")).toBe("# My manually maintained index\n");
    expect(await readFile(join(vault.root, "_templates/rule.md"), "utf8")).toBe("My rule template\n");
  });

  it("rebuilds a deleted generated index from the actual notes", async () => {
    const { root, vault } = await vaultFixture();
    const configuration = new Configuration(join(root, "private"), "linux");
    await configuration.publish(setupConfig(vault.root, { provider: "p", id: "m" }, { provider: "p", id: "m" }), undefined);
    const memory = new MemoryNotes(configuration, root);
    await memory.add({ vault: "global", folder: "", statement: "Use pnpm", type: "rule", body: "Use pnpm." });
    await unlink(join(vault.root, "index.md"));
    expect(await memory.get("global", "")).toMatchObject({ content: expect.stringContaining("Use pnpm") });
    expect(await readFile(join(vault.root, "index.md"), "utf8")).toContain("Use pnpm");
  });

  it("resolves shell operands in workdir without treating workdir alone as file access", async () => {
    const { root, vault } = await vaultFixture();
    const configuration = new Configuration(join(root, "private"), "linux");
    await configuration.publish(setupConfig(vault.root, { provider: "p", id: "m" }, { provider: "p", id: "m" }), undefined);
    const memory = new MemoryNotes(configuration, root);
    await expect(memory.guard("shell", { command: "cat note.md", workdir: vault.root })).rejects.toThrow("memory_get");
    await expect(memory.guard("shell", { command: "printf hello", workdir: vault.root })).resolves.toBeUndefined();
    await expect(memory.guard("shell", { command: "cat note.md", workdir: root })).resolves.toBeUndefined();
    await expect(memory.guard("shell", { command: 'printf "%s" "$(cat note.md)"', workdir: vault.root })).rejects.toThrow("memory_get");
    await expect(memory.guard("shell", { command: "echo hello > note.md", workdir: vault.root })).rejects.toThrow("memory_get");
  });

  it("refuses an asset filename rather than accepting an undiscoverable note", async () => {
    const { root, vault } = await vaultFixture();
    const configuration = new Configuration(join(root, "private"), "linux");
    await configuration.publish(setupConfig(vault.root, { provider: "p", id: "m" }, { provider: "p", id: "m" }), undefined);
    const memory = new MemoryNotes(configuration, root);
    await expect(memory.add({ vault: "global", folder: "", statement: "index", type: "rule", body: "Never hide an accepted note." })).rejects.toThrow("Reserved");
    expect(await vault.list()).toEqual([]);
  });
});
