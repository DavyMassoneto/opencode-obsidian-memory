import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";

const started = performance.now();
process.env.npm_execpath = "/usr/local/lib/node_modules/npm/bin/npm-cli.js";
const needed = [];
const biome = "node_modules/@biomejs/biome/package.json";
if (!existsSync(biome) || JSON.parse(readFileSync(biome, "utf8")).version !== "2.3.8") needed.push("@biomejs/biome@2.3.8");
const native = spawnSync(process.execPath, ["-e", 'require("node-pty")'], { encoding: "utf8", timeout: 10000 });
if (native.status !== 0) needed.push("node-pty@1.1.0");
console.log(JSON.stringify({ phase: "native-tooling", reusedFromVerifiedImage: needed.length === 0, missing: needed }));
if (needed.length) {
  const packages = spawnSync(process.execPath, [process.env.npm_execpath, "install", "--prefix", "/tooling", "--no-audit", "--no-fund", "--prefer-offline", ...needed], { stdio: "inherit", env: process.env, timeout: 120000 });
  if (packages.status !== 0) process.exit(packages.status ?? 1);
}
if (!existsSync("/tooling/uv")) {
  const response = await fetch("https://files.pythonhosted.org/packages/fe/2f/51a5de367c602592c018a42a23d57fba5f2689fe6c3bf025dcf043b39c61/uv-0.13.9-py3-none-manylinux_2_28_aarch64.whl");
  if (!response.ok) throw new Error(`uv download failed: ${response.status}`);
  const archive = Buffer.from(await response.arrayBuffer());
  if (createHash("sha256").update(archive).digest("hex") !== "ecb6028d79dc96fbeafffe5c8af62a7099487ebc05a701e76714eebcffd06375") throw new Error("uv archive digest mismatch");
  writeFileSync("/tooling/uv.whl", archive, { flag: "wx" });
  const extracted = spawnSync("python3", ["-c", 'import zipfile,os; z=zipfile.ZipFile("/tooling/uv.whl"); names=[n for n in z.namelist() if n.endswith("/uv")]; assert len(names)==1; f=open("/tooling/uv","xb"); f.write(z.read(names[0])); f.close(); os.chmod("/tooling/uv",0o755)'], { stdio: "inherit", timeout: 10000 });
  if (extracted.status !== 0) process.exit(extracted.status ?? 1);
  unlinkSync("/tooling/uv.whl");
}
const uv = spawnSync("/tooling/uv", ["--version"], { stdio: "inherit", timeout: 10000 });
if (uv.status !== 0) process.exit(uv.status ?? 1);
if (!process.argv.includes("--tools-only")) {
  const { installedPackage } = await import("../tests/helpers/package.ts");
  const installed = await installedPackage();
  await installed.stop();
}
console.log(JSON.stringify({ phase: "public-artifact-provisioning", seconds: (performance.now() - started) / 1000 }));
