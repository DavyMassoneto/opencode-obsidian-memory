import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, existsSync, lstatSync, mkdirSync, realpathSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const project = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), ".."));
const base = join(project, ".runtime", "infra");
let volume = project;
while (dirname(volume) !== volume && statSync(dirname(volume)).dev === statSync(project).dev) volume = dirname(volume);
const storage = join(volume, "tmp", "opencode", "m7-7tv");
const alias = storage;
const profile = "m7";
const socket = join(alias, profile, "docker.sock");
const image = join(base, "images", "ubuntu-24.04-arm64.img");
const env = {
  PATH: process.env.PATH,
  HOME: join(base, "home"),
  TMPDIR: join(alias, "tmp"),
  COLIMA_HOME: alias,
  COLIMA_CACHE_HOME: join(base, "cache", "colima"),
  LIMA_HOME: join(alias, "_lima"),
  XDG_CACHE_HOME: join(base, "cache"),
  DOCKER_CONFIG: join(base, "docker-client"),
};
const flags = [
  "start", "--profile", profile, "--activate=false", "--ssh-config=false", "--template=false",
  "--vm-type", "vz", "--arch", "aarch64", "--cpus", "4", "--memory", "4",
  "--disk", "40", "--root-disk", "20", "--mount-type", "virtiofs",
  "--mount", `${project}:w`, "--gateway-address", "192.168.65.2",
  "--port-forwarder", "none", "--disk-image", image, "--force-disk-image",
];
console.log(JSON.stringify({
  project, storage, alias, profile, environment: env, effectiveFlags: flags,
  vmDirectory: join(storage, "_lima", "colima-m7"),
  dockerHost: `unix://${socket}`, runtime: join(project, ".runtime", "dedicated-tests"),
  sharedContextActivation: false, sharedSSHConfiguration: false, credentials: "none",
}));
if (Buffer.byteLength(join(alias, "_lima", "colima-m7", "ssh.sock.1234567890123456")) >= 104) throw new Error("Isolated VM socket path is too long");
for (const part of [join(project, ".runtime"), base, join(volume, "tmp"), join(volume, "tmp", "opencode"), storage]) {
  const status = lstatSync(part, { throwIfNoEntry: false });
  if (status && (!status.isDirectory() || status.isSymbolicLink())) throw new Error(`Unsafe infrastructure path: ${part}`);
}
for (const path of [storage, env.HOME, env.COLIMA_CACHE_HOME, env.DOCKER_CONFIG, join(storage, "tmp"), dirname(image), dirname(alias)]) mkdirSync(path, { recursive: true });
if (realpathSync(alias) !== storage) throw new Error("Infrastructure storage escaped the SSD");
const run = (command, args, timeout = 30000) => {
  const result = spawnSync(command, args, { env, stdio: "inherit", timeout });
  if (result.error || result.status !== 0) throw new Error(`${command} failed: ${result.error?.message ?? result.status}`);
};
if (!existsSync(image)) run("curl", ["--fail", "--location", "--output", image, "https://cloud-images.ubuntu.com/releases/noble/release/ubuntu-24.04-server-cloudimg-arm64.img"], 300000);
const hash = createHash("sha256");
for await (const chunk of createReadStream(image)) hash.update(chunk);
if (hash.digest("hex") !== "50e24e1fb79e89116e939d90aa7738f7af48c442fa1bc2510131e0b39c50348e") throw new Error("Official Ubuntu image digest mismatch");
try {
  run("colima", flags, 540000);
} catch (error) {
  const probe = spawnSync("colima", ["ssh", "--profile", profile, "--", "sh", "-c", "command -v docker"], { env, encoding: "utf8", timeout: 30000 });
  if (probe.stderr.trim() || ![0, 1].includes(probe.status)) throw error;
  if (probe.status === 1) {
    run("colima", ["ssh", "--profile", profile, "--", "sudo", "apt-get", "update", "-o", "DPkg::Lock::Timeout=0"], 120000);
    run("colima", ["ssh", "--profile", profile, "--", "sudo", "env", "DEBIAN_FRONTEND=noninteractive", "apt-get", "install", "-y", "-o", "DPkg::Lock::Timeout=0", "docker.io"], 180000);
  }
  const configuration = spawnSync("colima", ["ssh", "--profile", profile, "--", "sudo", "test", "-f", "/etc/containerd/config.toml"], { env, encoding: "utf8", timeout: 30000 });
  if (configuration.status !== 1) throw error;
  run("colima", ["ssh", "--profile", profile, "--", "sudo", "sh", "-c", "test ! -e /etc/containerd/config.toml && install -d /etc/containerd && containerd config default | install -m 644 /dev/stdin /etc/containerd/config.toml"]);
  run("colima", ["stop", "--profile", profile], 60000);
  run("colima", flags, 60000);
}
run("colima", ["list", "--json"]);
run("docker", ["--host", `unix://${socket}`, "info", "--format", "{{.ID}} {{.OSType}}/{{.Architecture}} CPUs={{.NCPU}} Memory={{.MemTotal}} Root={{.DockerRootDir}}"]);
