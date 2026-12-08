import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Vault } from "../../src/services/vault.ts";
import type { Note } from "../../src/domain/note.ts";
import { Configuration, setupConfig } from "../../src/services/config.ts";
import { MemoryNotes } from "../../src/usecases/notes.ts";

const roots: string[] = [];

export async function vaultFixture() {
  const root = await mkdtemp(join(tmpdir(), "memory-vault-"));
  roots.push(root);
  await mkdir(join(root, "vault"));
  return { root, vault: new Vault(join(root, "vault")) };
}

export async function cleanDisk() {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
}

export async function memoryFixture() {
  const fixture = await vaultFixture();
  const configuration = new Configuration(join(fixture.root, "private"), process.platform === "win32" ? "win32" : "linux");
  await configuration.publish(setupConfig(fixture.vault.root, { provider: "p", id: "m" }, { provider: "p", id: "m" }), undefined);
  const memory = new MemoryNotes(configuration, fixture.root);
  const original = await memory.add({ vault: "global", folder: "", statement: "Use npm", type: "rule", body: "Use npm for packages." });
  return { ...fixture, configuration, memory, original };
}

export const exampleNote: Note = {
  metadata: {
    id: "01JABCDE7XKQ2M9V3RTN8WPZ5F", type: "rule",
    created: "2026-12-07", updated: "2026-12-07",
  },
  body: "Use pnpm.",
};
