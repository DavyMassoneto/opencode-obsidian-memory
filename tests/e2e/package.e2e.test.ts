import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { commandForms, installedPackage, startOfflineHost } from "#test-helpers";

it("loads an actual packed and installed package into OpenCode and publishes settings through its command", async () => {
  const installed = await installedPackage();
  try {
    const host = await startOfflineHost(installed.path);
    try {
      const session = await host.client.session.create({ title: "Installed memory package", location: { directory: host.project } });
      await commandForms(host.client, session.id, "memory-setup", [
        { title: "Memory settings", value: "limits.maxBodyChars" },
        { title: "limits.maxBodyChars", value: "1400" },
        { title: "Memory settings", value: "done" },
      ]);
      expect((await host.configuration.read()).config?.limits.maxBodyChars).toBe(1400);
      expect(await readFile(join(installed.path, "build", "src", "opencode", "tui.js"), "utf8")).toContain("opencode-obsidian-memory.tui");
      expect(await readFile(join(installed.path, "dist", "gui-experimental.cjs"), "utf8")).toContain("Use the native memory question");
      const plugins = await host.client.plugin.list({ location: { directory: host.project } });
      expect(plugins.data.some((entry) => entry.id === "opencode-obsidian-memory")).toBe(true);
      expect((await host.client.message.list({ sessionID: session.id })).data.filter((entry) => entry.type === "assistant")).toEqual([]);
    } finally {
      await host.stop();
    }
  } finally {
    await installed.stop();
  }
});
