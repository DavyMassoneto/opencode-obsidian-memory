import { afterEach, expect, it } from "vitest";
import { cleanDisk, memoryFixture } from "#test-helpers";
import { SemanticSearch } from "../../src/usecases/semantic.ts";

afterEach(cleanDisk);

it("finds a real cross-language note and refreshes persisted vectors after disk changes and archival", async () => {
  const { configuration, memory, root } = await memoryFixture();
  const target = await memory.add({
    vault: "global", folder: "Deployment", statement: "Publicação protegida", type: "rule",
    body: "Antes de publicar em produção, execute as migrações do banco de dados e confira a restauração do backup.",
  });
  await memory.add({ vault: "global", folder: "", statement: "Coffee", type: "fact", body: "The cafeteria serves coffee and fresh bread." });
  const query = "What must be done to safely deploy the application to production?";
  const search = new SemanticSearch(configuration, root);
  const hits = await search.search(query, "both");
  expect(hits[0]?.path).toBe(target.path);
  await memory.update("global", target.path, { body: "A completely different note about coffee and bread." });
  const changed = await new SemanticSearch(configuration, root).search(query, "global");
  expect(changed.find((hit) => hit.path === target.path)?.body).toContain("completely different");
  expect(changed.find((hit) => hit.path === target.path)?.score).not.toBe(hits[0]?.score);
  await memory.archive("global", target.path);
  expect((await new SemanticSearch(configuration, root).search(query, "global")).some((hit) => hit.path === target.path)).toBe(false);
});
