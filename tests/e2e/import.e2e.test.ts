import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { commandForms, startHost } from "#test-helpers";

it("imports a real historical source with the configured live helper and removes that helper afterwards", async () => {
  const host = await startHost();
  try {
    const session = await host.client.session.create({ title: "Historical memory import", location: { directory: host.project } });
    const projectVault = join(host.root, "project-memory");
    await commandForms(host.client, session.id, "memory-init", [
      { title: "Project name", value: "Import acceptance" },
      { title: "Project vault path", value: projectVault },
    ]);
    await mkdir(join(host.project, ".memory"));
    const source = "Project rule: always run `npm run verify -- --strict` to verify this repository. Preserve the exact command, including both double hyphens.";
    await writeFile(join(host.project, ".memory", "observations.md"), source);
    await host.client.session.command({ sessionID: session.id, name: "memory-import", text: "" }, { signal: AbortSignal.timeout(150000) });
    const names = await readdir(projectVault, { recursive: true });
    const notes = names.filter((name) => name.endsWith(".md") && !name.endsWith("index.md") && !name.startsWith("_templates"));
    expect(notes.length).toBeGreaterThan(0);
    const contents = await Promise.all(notes.map((name) => readFile(join(projectVault, name), "utf8")));
    expect(contents.some((text) => text.includes("npm run verify -- --strict"))).toBe(true);
    expect(await readFile(join(host.project, ".memory", "observations.md"), "utf8")).toBe(source);
    expect((await host.client.session.list({})).data.filter((entry) => entry.title?.startsWith("obsidian-memory:"))).toEqual([]);
    expect(await host.client.session.form.list({ sessionID: session.id })).toEqual([]);
  } catch (error) {
    await host.preserveFailure("", []);
    throw error;
  } finally {
    await host.stop();
  }
});
