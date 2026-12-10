import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { performance } from "node:perf_hooks";

const started = performance.now();
const offline = process.argv.includes("--no-inference");
const local = process.argv.includes("--local-models");
if (local) {
  process.env.PATH = `/tooling:${process.env.PATH}`;
  if (process.platform === "linux") process.env.MEMORY_TEST_MODEL_CACHE = "/tooling/laya-cache";
}
const npm = process.env.npm_execpath ?? (process.platform === "win32"
  ? join(dirname(process.execPath), "node_modules", "npm", "bin", "npm-cli.js")
  : join(dirname(process.execPath), "..", "lib", "node_modules", "npm", "bin", "npm-cli.js"));
const manifest = JSON.parse(readFileSync("package.json", "utf8"));
if (process.argv.includes("--installed")) {
  for (const [name, version] of Object.entries({ ...manifest.dependencies, ...manifest.devDependencies })) {
    const installed = JSON.parse(readFileSync(join("node_modules", name, "package.json"), "utf8")).version;
    if (installed !== version) throw new Error(`Installed dependency mismatch: ${name} ${installed} != ${version}`);
  }
}
const phase = async (name, command, args, env = process.env) => {
  const start = performance.now();
  console.log(JSON.stringify({ phase: name, state: "start", elapsedSeconds: (start - started) / 1000 }));
  const result = await new Promise((resolve) => {
    const child = spawn(command, args, { env, stdio: "inherit", timeout: Math.max(1, Math.floor(300000 - (start - started))) });
    child.once("error", (error) => resolve({ status: null, error }));
    child.once("close", (status) => resolve({ status }));
  });
  console.log(JSON.stringify({ phase: name, state: "end", seconds: (performance.now() - start) / 1000, exit: result.status, error: result.error?.message }));
  if (result.error || result.status !== 0) throw new Error(`Verification phase ${name} failed`);
};
if (!process.argv.includes("--installed")) await phase("install", process.execPath, [npm, "ci", "--ignore-scripts", "--no-audit", "--no-fund", "--prefer-offline"]);
const env = { ...process.env, ...(offline ? { npm_config_offline: "true" } : {}) };
for (const name of ["test", "lint", "typecheck", "build"]) await phase(name, process.execPath, [npm, "run", name], env);
const scenarios = await Promise.allSettled([
  ...(!offline ? [phase("local-models", process.execPath, [npm, "run", "test:model"], env)] : []),
  phase(offline || local ? "host-without-inference" : "all-host-scenarios", process.execPath, [npm, "run", offline || local ? "test:host" : "test:e2e"], env),
]);
for (const result of scenarios) if (result.status === "rejected") throw result.reason;
if (process.argv.includes("--desktop")) {
  await phase("desktop", process.execPath, ["scripts/desktop-test.mjs", "--inside-container"], env);
}
const seconds = (performance.now() - started) / 1000;
if (process.platform === "linux" && existsSync("/sys/fs/cgroup/memory.peak")) {
  console.log(JSON.stringify({
    phase: "container-memory",
    peakBytes: Number(readFileSync("/sys/fs/cgroup/memory.peak", "utf8")),
    events: readFileSync("/sys/fs/cgroup/memory.events", "utf8").trim(),
  }));
}
console.log(JSON.stringify({ phase: "total", seconds, acceptance: offline ? "without-inference" : local ? "local-models-without-remote-inference" : "complete", budgetSeconds: 300, passed: seconds <= 300 }));
if (seconds > 300) process.exitCode = 1;
