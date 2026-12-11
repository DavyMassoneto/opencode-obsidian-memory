import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { realpathSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";

const project = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const started = performance.now();
if (process.argv.includes("--inside-container")) {
  const startup = performance.now();
  execFileSync(process.execPath, ["scripts/desktop-profile.mjs", "/opt/OpenCode/ai.opencode"], { cwd: project, timeout: 45000, stdio: "inherit" });
  console.log(JSON.stringify({ phase: "desktop-startup", seconds: (performance.now() - startup) / 1000 }));
  const scenario = performance.now();
  execFileSync("python3", ["tests/helpers/desktop-ui.py"], { cwd: project, timeout: 120000, stdio: "inherit" });
  console.log(JSON.stringify({ phase: "desktop-scenario", seconds: (performance.now() - scenario) / 1000 }));
  process.exit(0);
}
const image = "memory-rewrite-desktop:2.4.1";
const name = `memory-desktop-${randomUUID()}`;
if (process.platform === "darwin" && !process.env.DOCKER_HOST) {
  let volume = realpathSync(project);
  while (dirname(volume) !== volume && statSync(dirname(volume)).dev === statSync(project).dev) volume = dirname(volume);
  process.env.DOCKER_HOST = `unix://${join(volume, "tmp", "opencode", "m7-7tv", "m7", "docker.sock")}`;
  process.env.DOCKER_CONFIG = join(project, ".runtime", "infra", "docker-client");
}
const docker = (args, timeout = 30000) => execFileSync("docker", args, { cwd: project, timeout, encoding: "utf8" }).trim();
console.log(JSON.stringify({ project, image, docker: process.env.DOCKER_HOST ?? "default socket", container: name, profile: "/profile inside the new container", mounts: [], ports: {}, network: "none after image build", credentials: "none", database: ":memory:" }));
try {
  docker(["info", "--format", "{{.ID}}"]);
} catch {
  throw new Error(`Docker indisponível em ${process.env.DOCKER_HOST ?? "socket configurado"}. No macOS, execute node scripts/prepare-docker.mjs para iniciar somente o perfil dedicado m7; nenhum daemon default foi alterado.`);
}
execFileSync("docker", ["build", "--platform", "linux/arm64", "--tag", image, "--file", "tests/helpers/Desktop.Dockerfile", "."], {
  cwd: project, timeout: 420000, stdio: "inherit",
});
docker(["create", "--name", name, "--platform", "linux/arm64", "--shm-size", "512m", "--network", "none", image, "tail", "-f", "/dev/null"]);
try {
  if (docker(["inspect", name, "--format", "{{json .Mounts}}"]) !== "[]") throw new Error("Desktop test must not mount host files");
  if (docker(["inspect", name, "--format", "{{.HostConfig.NetworkMode}}"]) !== "none") throw new Error("Desktop test must have no external network");
  docker(["start", name]);
  console.log(docker(["exec", name, "node", "scripts/develop.mjs", "npm", "run", "build"], 45000));
  console.log(docker(["exec", name, "node", "scripts/desktop-test.mjs", "--inside-container"], 165000));
} finally {
  docker(["rm", "--force", name]);
}
console.log(JSON.stringify({ phase: "desktop-total-with-build-and-cleanup", seconds: (performance.now() - started) / 1000 }));
