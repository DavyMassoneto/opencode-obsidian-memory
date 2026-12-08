import { join } from "node:path";
import { readdir } from "node:fs/promises";
import { afterEach, expect, it } from "vitest";
import { cleanDisk, vaultFixture } from "#test-helpers";
import { LocalEmbeddings } from "../../src/services/embeddings.ts";

afterEach(cleanDisk);

it("downloads the actual multilingual E5 model only into its supplied cache and returns normalized 384-dimensional vectors", async () => {
  const { root } = await vaultFixture();
  const cache = join(root, "models");
  console.log(JSON.stringify({ cache, credentials: "none", model: "Xenova/multilingual-e5-small", remote: "https://huggingface.co" }));
  const embeddings = new LocalEmbeddings(cache);
  try {
    const query = await embeddings.embed("How do we manage dependencies?", "query");
    const passage = await embeddings.embed("Use npm for package installation.", "passage");
    expect(query).toHaveLength(384);
    expect(passage).toHaveLength(384);
    expect(Math.hypot(...query)).toBeCloseTo(1, 5);
    expect(query.every(Number.isFinite)).toBe(true);
    expect(await readdir(join(cache, "Xenova", "multilingual-e5-small"))).toContain("onnx");
    console.log(`Real E5 vectors: dimensions=${query.length}; query norm=${Math.hypot(...query)}; passage norm=${Math.hypot(...passage)}`);
  } finally {
    await embeddings.close();
  }
});
