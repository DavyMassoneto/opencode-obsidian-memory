import { spawn } from "node-pty";
import { Terminal } from "@xterm/headless";
import { chmodSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

export function terminal(binary: string, args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  if (process.platform === "darwin") {
    const require = createRequire(import.meta.url);
    chmodSync(join(dirname(require.resolve("node-pty/package.json")), "prebuilds", `darwin-${process.arch}`, "spawn-helper"), 0o755);
  }
  const child = spawn(binary, args, { name: "xterm-256color", cols: 140, rows: 45, cwd, env });
  const screen = new Terminal({ cols: 140, rows: 45, allowProposedApi: true });
  screen.onData((data) => child.write(data));
  let exited = false;
  const stopped = new Promise<void>((resolve) => child.onExit(() => {
    exited = true;
    resolve();
  }));
  const output = () => Array.from({ length: screen.rows }, (_, index) =>
    screen.buffer.active.getLine(screen.buffer.active.viewportY + index)?.translateToString(true) ?? "",
  ).join("\n");
  let consume: (() => void) | undefined;
  child.onData((data) => {
    screen.write(data, () => consume?.());
  });
  return {
    output,
    send: (text: string) => child.write(text),
    stop: async () => {
      if (!exited) child.kill();
      await stopped;
      screen.dispose();
    },
    expect: (text: string) => new Promise<void>((accept, reject) => {
      const deadline = AbortSignal.timeout(20000);
      const timeout = () => {
        exit.dispose();
        consume = undefined;
        reject(new Error(`Terminal did not show ${text}: ${output()}`));
      };
      const exit = child.onExit(({ exitCode }) => {
        deadline.removeEventListener("abort", timeout);
        consume = undefined;
        reject(new Error(`Terminal exited ${exitCode}: ${output()}`));
      });
      consume = () => {
        if (!output().includes(text)) return;
        consume = undefined;
        deadline.removeEventListener("abort", timeout);
        exit.dispose();
        accept();
      };
      deadline.addEventListener("abort", timeout, { once: true });
      consume();
    }),
  };
}
