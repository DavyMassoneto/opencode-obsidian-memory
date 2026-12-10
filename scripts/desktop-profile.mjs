import { spawn, execFileSync } from "node:child_process";
import { mkdir, open, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Configuration, setupConfig } from "../build/src/services/config.js";

const binary = process.argv[2];
if (!binary) throw new Error("Pass the actual isolated desktop executable");
const root = "/profile";
const home = join(root, "home");
const config = join(root, "config", "opencode");
const project = join(root, "project");
const vault = join(root, "vault");
console.log(JSON.stringify({ root, home, config, project, vault, database: ":memory:", credentials: "none", display: "private Xvfb" }));
for (const path of [home, config, project, vault, join(root, "desktop"), join(root, "tmp")]) {
  await mkdir(path, { recursive: true });
}
await writeFile(join(config, "opencode.json"), JSON.stringify({ plugins: ["/workspace"] }), { flag: "wx" });
await writeFile(join(root, "desktop", "opencode.settings"), JSON.stringify({ firstLaunchOnboardingComplete: true }), { flag: "wx" });
const model = { provider: "omniroute", id: "cc/claude-haiku-5-5" };
await new Configuration(join(config, "opencode-obsidian-memory"), "linux").publish(setupConfig(vault, model, model), undefined);
await writeFile(join(vault, "desktop.md"), "Desktop export preserves original source bytes.\r\n", { flag: "wx" });
const xvfbLog = await open(join(root, "xvfb.log"), "wx");
const xvfb = spawn("Xvfb", ["-displayfd", "1", "-screen", "0", "1400x1000x24", "-ac"], {
  detached: true, stdio: ["ignore", "pipe", xvfbLog.fd],
});
const display = await new Promise((resolve, reject) => {
  xvfb.stdout.once("data", (data) => resolve(`:${data.toString().trim()}`));
  xvfb.once("error", reject);
  xvfb.once("exit", (code) => reject(new Error(`Xvfb exited ${code}`)));
});
xvfb.stdout.destroy();
xvfb.unref();
await xvfbLog.close();
const env = {
  PATH: process.env.PATH, HOME: home, USERPROFILE: home, DISPLAY: display,
  OPENCODE_DESKTOP_TEST_ROOT: root, OPENCODE_CONFIG_DIR: config, OPENCODE_DB: ":memory:",
  XDG_CONFIG_HOME: join(root, "config"), XDG_DATA_HOME: join(root, "data"),
  XDG_CACHE_HOME: join(root, "cache"), XDG_STATE_HOME: join(root, "state"),
  TMPDIR: join(root, "tmp"),
};
const log = await open(join(root, "desktop.log"), "wx");
const child = spawn(binary, ["--no-sandbox", "--disable-gpu", `opencode://open-project?directory=${encodeURIComponent(project)}`], {
  detached: true, env, stdio: ["ignore", log.fd, log.fd],
});
child.unref();
await log.close();
execFileSync("xdotool", ["search", "--sync", "--onlyvisible", "--name", "OpenCode"], { env, timeout: 30000 });
console.log(JSON.stringify({ display, desktopPID: child.pid, xvfbPID: xvfb.pid }));
