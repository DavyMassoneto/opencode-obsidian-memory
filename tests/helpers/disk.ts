import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Vault } from "../../src/services/vault.ts";
import type { Note } from "../../src/domain/note.ts";
import { Configuration, setupConfig } from "../../src/services/config.ts";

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

export const exampleNote: Note = {
  metadata: {
    id: "01JABCDE7XKQ2M9V3RTN8WPZ5F", type: "rule",
    created: "2026-12-07", updated: "2026-12-07",
  },
  body: "Use pnpm.",
};
