import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { unzipSync } from "fflate";
import { expect, it } from "vitest";
import { startOfflineHost, terminal } from "#test-helpers";

it("types and submits the slash command in the real TUI and exports exact UTF-8, CRLF and binary bytes", async () => {
  const host = await startOfflineHost();
  try {
    const session = await host.client.session.create({ title: "TUI memory validation", location: { directory: host.project } });
    const original = Buffer.from("Terminal export preserves original bytes.\r\nMemória intacta.\r\n");
    const binaryContent = Uint8Array.of(0, 255, 13, 10, 128, 42);
    await writeFile(join(host.vault, "terminal.md"), original);
    await writeFile(join(host.vault, "terminal.bin"), binaryContent);
    const require = createRequire(import.meta.url);
    const binary = process.env.OPENCODE_BIN ?? join(
      dirname(require.resolve(`@opencode/cli-${process.platform === "win32" ? "windows" : process.platform}-${process.arch}/package.json`)), "bin",
      process.platform === "win32" ? "opencode.exe" : "opencode",
    );
    const tui = terminal(binary, ["--session", session.id, host.project], host.project, {
        ...process.env, HOME: join(host.root, "home"), USERPROFILE: join(host.root, "home"),
        OPENCODE_CONFIG_DIR: join(host.root, "config"), OPENCODE_DB: ":memory:",
        XDG_CONFIG_HOME: join(host.root, "xdg-config"), XDG_DATA_HOME: join(host.root, "data"),
        XDG_CACHE_HOME: join(host.root, "cache"), XDG_STATE_HOME: join(host.root, "state"),
        TMPDIR: join(host.root, "tmp"), TEMP: join(host.root, "tmp"), TMP: join(host.root, "tmp"),
        OMNIROUTE_API_KEY: undefined, TYPESAFE_API_KEY: undefined, TERM: "xterm-256color",
    });
    try {
      await tui.expect("TUI memory validation");
      tui.send("/memory-export");
      await tui.expect("Export the global");
      tui.send("\r");
      await tui.expect("/memory-export");
      tui.send("\r");
      await tui.expect("Export folder");
      await tui.expect("esc");
      tui.send(`\u0001\u000b${join(host.root, "exports")}\r`);
      await tui.expect("Export filename");
      tui.send("\u0001\u000bterminal.zip\r");
      await tui.expect("Memory export");
      tui.send("\r");
      await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(30000) });
      await host.client.session.command({ sessionID: session.id, name: "memory-import", text: "" });
      await tui.expect("Imported 0 memory notes.");
    } finally {
      await tui.stop();
    }
    const entries = unzipSync(await readFile(join(host.root, "exports", "terminal.zip")));
    expect(Buffer.from(entries["global/terminal.md"] ?? [])).toEqual(original);
    expect(entries["global/terminal.bin"]).toEqual(binaryContent);
    expect(await readFile(join(host.vault, "terminal.md"))).toEqual(original);
    expect(await host.client.session.form.list({ sessionID: session.id })).toEqual([]);
    expect(await host.client.session.inbox.list({ sessionID: session.id })).toEqual([]);
    expect((await host.client.message.list({ sessionID: session.id })).data.filter((message) => message.type === "assistant")).toEqual([]);
  } finally {
    await host.stop();
  }
});
