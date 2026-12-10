import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";

const project = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const base = resolve(process.env.MEMORY_TEST_RUNTIME_DIR ?? join(homedir(), ".cache", "opencode-memory-rewrite-7tvzl2jc"));
const name = `memory-verification-${randomUUID()}`;
const root = join(base, "runs", name);
const image = process.env.MEMORY_TEST_IMAGE ?? "memory-rewrite-desktop:2.4.1";
const provision = process.argv.includes("--provision");
const models = process.argv.includes("--models");
const started = performance.now();
console.log(JSON.stringify({ project, source: "fresh source snapshot; read-only bind mounts", root, cache: join(base, "npm"), modelCache: join(base, "tooling", "laya-cache"), image, container: name, docker: process.env.DOCKER_HOST ?? "current Docker context", network: provision ? "public package provisioning only" : models ? "public npm/PyPI/Python/HuggingFace artifacts; no remote inference credentials" : "none", credentials: "none", database: ":memory:" }));
const docker = (args, timeout = 30000) => {
  const result = spawnSync("docker", args, { cwd: project, encoding: "utf8", timeout });
  if (result.status !== 0 || result.error) throw new Error(result.stderr || result.error?.message || "Docker failed");
  return result.stdout.trim();
};
console.log(docker(["image", "inspect", image, "--format", "{{.Id}} {{.Os}}/{{.Architecture}}"]));
for (const path of [root, join(root, "source"), join(root, "profile"), join(root, "profile", "tmp"), join(root, "build"), join(root, "dist"), join(base, "npm"), join(base, "tooling")]) mkdirSync(path, { recursive: true });
const args = ["run", "--name", name, "--network", provision || models ? "bridge" : "none", "--shm-size", "512m"];
for (const entry of readdirSync(project, { withFileTypes: true })) {
  if ([".git", ".worktrees", ".runtime", "node_modules", "build", "dist"].includes(entry.name)) continue;
  const snapshot = join(root, "source", entry.name);
  cpSync(join(project, entry.name), snapshot, { recursive: true, errorOnExist: true, force: false });
  args.push("--mount", `type=bind,source=${snapshot},target=/workspace/${entry.name},readonly`);
}
cpSync(join(project, "node_modules", "@xterm", "headless"), join(root, "xterm"), { recursive: true, errorOnExist: true, force: false });
for (const [source, target, readonly] of [
  [join(root, "profile"), "/profile", false],
  [join(root, "build"), "/workspace/build", false],
  [join(root, "dist"), "/workspace/dist", false],
  [join(base, "npm"), "/profile/tmp/opencode/workspace/cache/npm", false],
  [join(root, "xterm"), "/workspace/node_modules/@xterm/headless", true],
]) args.push("--mount", `type=bind,source=${source},target=${target}${readonly ? ",readonly" : ""}`);
args.push("--mount", `type=bind,source=${join(base, "tooling")},target=/tooling`);
if (!provision) {
  for (const module of ["@biomejs", "node-pty"]) {
    const source = join(base, "tooling", "node_modules", module);
    if (existsSync(source)) args.push("--mount", `type=bind,source=${source},target=/workspace/node_modules/${module},readonly`);
  }
}
args.push("--env", "HOME=/profile/home", "--env", "TMPDIR=/profile/tmp", "--env", "TEMP=/profile/tmp", "--env", "TMP=/profile/tmp", "--workdir", "/workspace", "--entrypoint", "node", image, "scripts/develop.mjs", "node");
if (provision) {
  args.push("--experimental-strip-types", "scripts/provision.mjs");
  if (models) args.push("--tools-only");
} else {
  args.push("--input-type=module", "-e", `const {existsSync,symlinkSync}=await import("node:fs"); if(!existsSync("node_modules/.bin/biome"))symlinkSync("../@biomejs/biome/bin/biome","node_modules/.bin/biome"); process.argv.push("--installed","${models ? "--local-models" : "--no-inference"}","--desktop"); await import("./scripts/verify.mjs");`);
}
let result;
try {
  result = spawnSync("docker", args, { cwd: project, stdio: "inherit", timeout: 300000 });
  process.exitCode = result.status ?? 1;
} finally {
  docker(["rm", "--force", name]);
}
const seconds = (performance.now() - started) / 1000;
console.log(JSON.stringify({ phase: provision ? "provision-total" : "docker-total", seconds, exit: result.status, error: result.error?.message }));
if (!provision && seconds > 300) process.exitCode = 1;
