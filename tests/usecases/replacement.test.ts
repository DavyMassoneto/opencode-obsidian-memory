import { open, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { cleanDisk, memoryFixture } from "#test-helpers";
import { MemoryNotes } from "../../src/usecases/notes.ts";

afterEach(cleanDisk);

it("refuses a preexisting archive before publishing or linking a successor", async () => {
  const { memory, vault, original } = await memoryFixture();
  const originalBytes = await readFile(join(vault.root, original.path), "utf8");
  await vault.create(`archive/${original.path}`, { ...original.note, body: "A divergent, earlier archive." });
  await expect(memory.succeed("global", original.path, {
    folder: "", statement: "Use pnpm", type: "rule", body: "Use pnpm for packages.",
  })).rejects.toThrow();
  expect(await readFile(join(vault.root, original.path), "utf8")).toBe(originalBytes);
  expect((await vault.list()).map((entry) => entry.path)).toEqual([original.path]);
  expect((await vault.get(`archive/${original.path}`)).note.body).toBe("A divergent, earlier archive.");
});

it("resumes only its proven publications after a real successor write lock is released", async () => {
  const { memory, configuration, root, vault, original } = await memoryFixture();
  const originalBytes = await readFile(join(vault.root, original.path), "utf8");
  const lockPath = join(vault.root, "Use pnpm.md.lock");
  const lock = await open(lockPath, "wx");
  try {
    await expect(memory.succeed("global", original.path, {
      folder: "", statement: "Use pnpm", type: "rule", body: "Use pnpm for packages.",
    })).rejects.toThrow();
    expect(await readFile(join(vault.root, original.path), "utf8")).toBe(originalBytes);
    expect((await vault.list()).map((entry) => entry.path)).toEqual([original.path]);
    expect((await vault.get(`archive/${original.path}`)).note.metadata.replacedBy).toBe("[[Use pnpm]]");
  } finally {
    await lock.close();
    await unlink(lockPath);
  }
  const resumed = new MemoryNotes(configuration, root);
  const completed = await resumed.succeed("global", original.path, {
    folder: "", statement: "Use pnpm", type: "rule", body: "Use pnpm for packages.",
  });
  expect(completed.successor.note.metadata.replaces).toBe("[[archive/Use npm]]");
  expect((await vault.list()).map((entry) => entry.path)).toEqual(["Use pnpm.md"]);
  const retried = await resumed.succeed("global", original.path, {
    folder: "", statement: "Use pnpm", type: "rule", body: "Use pnpm for packages.",
  });
  expect(retried.successor.note.metadata.id).toBe(completed.successor.note.metadata.id);
});

it("preserves a changed original during a pending replacement", async () => {
  const { memory, vault, original } = await memoryFixture();
  const lockPath = join(vault.root, "Use pnpm.md.lock");
  const lock = await open(lockPath, "wx");
  try {
    await expect(memory.succeed("global", original.path, {
      folder: "", statement: "Use pnpm", type: "rule", body: "Use pnpm for packages.",
    })).rejects.toThrow();
  } finally {
    await lock.close();
    await unlink(lockPath);
  }
  const source = join(vault.root, original.path);
  await writeFile(source, (await readFile(source, "utf8")).replace("Use npm for packages.", "The user changed this instruction."));
  await expect(memory.succeed("global", original.path, {
    folder: "", statement: "Use pnpm", type: "rule", body: "Use pnpm for packages.",
  })).rejects.toThrow("changed");
  expect((await vault.get(original.path)).note.body).toBe("The user changed this instruction.");
  await expect(vault.get("Use pnpm.md")).rejects.toThrow();
});

it("refuses to reuse an archive changed after its own pending publication", async () => {
  const { memory, vault, original } = await memoryFixture();
  const lockPath = join(vault.root, "Use pnpm.md.lock");
  const lock = await open(lockPath, "wx");
  try {
    await expect(memory.succeed("global", original.path, {
      folder: "", statement: "Use pnpm", type: "rule", body: "Use pnpm for packages.",
    })).rejects.toThrow();
  } finally {
    await lock.close();
    await unlink(lockPath);
  }
  const archive = await vault.get(`archive/${original.path}`);
  await vault.update(archive, { ...archive.note, body: "User-maintained archival evidence." });
  await expect(memory.succeed("global", original.path, {
    folder: "", statement: "Use pnpm", type: "rule", body: "Use pnpm for packages.",
  })).rejects.toThrow("changed");
  expect((await vault.get(original.path)).note.body).toBe(original.note.body);
  expect((await vault.get(archive.path)).note.body).toBe("User-maintained archival evidence.");
  await expect(vault.get("Use pnpm.md")).rejects.toThrow();
});

it("preserves a successor collision introduced while replacement was pending", async () => {
  const { memory, vault, original } = await memoryFixture();
  const lockPath = join(vault.root, "Use pnpm.md.lock");
  const lock = await open(lockPath, "wx");
  try {
    await expect(memory.succeed("global", original.path, {
      folder: "", statement: "Use pnpm", type: "rule", body: "Use pnpm for packages.",
    })).rejects.toThrow();
  } finally {
    await lock.close();
    await unlink(lockPath);
  }
  await vault.create("Use pnpm.md", { ...original.note, body: "An independent publication." });
  await expect(memory.succeed("global", original.path, {
    folder: "", statement: "Use pnpm", type: "rule", body: "Use pnpm for packages.",
  })).rejects.toThrow();
  expect((await vault.get(original.path)).note.body).toBe(original.note.body);
  expect((await vault.get("Use pnpm.md")).note.body).toBe("An independent publication.");
});
