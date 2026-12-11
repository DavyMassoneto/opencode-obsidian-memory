import { join } from "node:path";
import { MemoryIndex } from "../services/index.ts";
import { Vault, revision } from "../services/vault.ts";

export async function refreshVault(vault: Vault, privateDirectory: string): Promise<void> {
  const index = new MemoryIndex(join(privateDirectory, "index", "memory.sqlite"));
  try {
    for (const asset of await vault.assets()) {
      const expected = asset.update ? index.assetRevision(vault.root, asset.path) : undefined;
      if (await vault.asset(asset.path, asset.content, expected)) {
        index.recordAsset(vault.root, asset.path, revision(asset.content));
      }
    }
    index.synchronize(vault.root, await vault.list());
  } finally {
    index.close();
  }
}
