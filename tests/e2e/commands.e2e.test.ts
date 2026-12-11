import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { unzipSync } from "fflate";
import { commandForms, startOfflineHost } from "#test-helpers";
import { MemoryEvents } from "../../src/opencode/rpc.ts";

it("executes setup, init, doctor, export and repair through real forms without inference or provider credentials", async () => {
  const host = await startOfflineHost();
  try {
    const session = await host.client.session.create({ title: "Native memory commands without inference", location: { directory: host.project } });
    await host.client.session.command({ sessionID: session.id, name: "memory-import", text: "" }, { signal: AbortSignal.timeout(10000) });
    expect((await host.client.session.list({})).data.map((entry) => entry.id)).toEqual([session.id]);
    await commandForms(host.client, session.id, "memory-setup", [
      { title: "Memory settings", value: "limits.maxBodyChars" },
      { title: "limits.maxBodyChars", value: "1200" },
      { title: "Memory settings", value: "done" },
    ]);
    expect((await host.configuration.read()).config?.limits.maxBodyChars).toBe(1200);
    const projectVault = join(host.root, "project-memory");
    await commandForms(host.client, session.id, "memory-init", [
      { title: "Project name", value: "Command project" },
      { title: "Project vault path", value: projectVault },
    ]);
    expect((await host.configuration.read()).config?.projects).toEqual([{ name: "Command project", folder: host.project, vault: projectVault }]);
    expect(await readFile(join(projectVault, "index.md"), "utf8")).toContain("# Memory");
    await writeFile(join(host.vault, "Manual note.md"), "A manually written note without frontmatter.");
    await commandForms(host.client, session.id, "memory-doctor", [
      { title: "Memory doctor", value: "done" },
      { title: "Complete blank note?", value: "yes" },
      { title: "Memory type", value: "fact" },
      { title: "Memory body", value: "Keep the manually written fact in full." },
    ]);
    const repaired = await readFile(join(host.vault, "Manual note.md"), "utf8");
    expect(repaired).toContain("type: fact");
    expect(repaired).toContain("Keep the manually written fact in full.");
    const exports = join(host.root, "exports");
    await commandForms(host.client, session.id, "memory-export", [
      { title: "Export folder", value: exports },
      { title: "Export filename", value: "memory.zip" },
      { title: "Memory export", value: "done" },
    ]);
    const exported = unzipSync(await readFile(join(exports, "memory.zip")));
    expect(Buffer.from(exported["global/Manual note.md"] ?? []).toString()).toBe(repaired);
    expect(exported["project/index.md"]).toBeDefined();
    const beforeRepair = await host.configuration.read();
    if (!beforeRepair.config) throw new Error("Expected a configured vault");
    await writeFile(host.configuration.path, JSON.stringify({
      ...beforeRepair.config, limits: { ...beforeRepair.config.limits, maxBodyChars: 0 },
    }));
    await commandForms(host.client, session.id, "memory-setup", [
      { title: "Observer and consolidator model", cancel: true },
      { title: "Memory agent model", cancel: true },
      { title: "Global vault", value: "attach" },
      { title: "Global vault path", value: host.vault },
      { title: "Privacy and publication", value: "save" },
    ]);
    const repairedSettings = (await host.configuration.read()).config;
    expect(repairedSettings?.limits.maxBodyChars).toBe(1000);
    expect(repairedSettings?.observer.model).toEqual(beforeRepair.config.observer.model);
    const messages = await host.client.message.list({ sessionID: session.id, limit: 100 });
    expect(messages.data.filter((message) => message.type === "assistant")).toEqual([]);
    const inbox = await host.client.session.inbox.list({ sessionID: session.id });
    expect(inbox).toEqual([]);
    expect(messages.data).toEqual([]);
    const status = await host.client.rpc(MemoryEvents).status({ sessionID: session.id }, { location: { directory: host.project } });
    expect(status.message).toBe("Imported 0 memory notes.");
  } finally {
    await host.stop();
  }
});
