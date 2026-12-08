import { execFile } from "node:child_process";
import { copyFile, mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import { promisify } from "node:util";

export async function installedPackage() {
  const temporary = await realpath(tmpdir());
  const root = await mkdtemp(join(temporary, "memory-package-"));
  const distance = relative(temporary, root);
  if (isAbsolute(distance) || distance === ".." || distance.startsWith(`..${sep}`)) throw new Error("Package test must stay isolated");
  const cache = process.env.npm_config_cache
    && await realpath(process.env.npm_config_cache) === join(dirname(temporary), "cache", "npm")
    ? process.env.npm_config_cache : join(root, "cache");
  console.log(JSON.stringify({ packageTest: root, home: join(root, "home"), cache, npmRegistry: "https://registry.npmjs.org/", database: "none", credentials: "none" }));
  await mkdir(join(root, "home"));
  const env = {
    ...process.env, HOME: join(root, "home"), USERPROFILE: join(root, "home"),
    npm_config_userconfig: join(root, "user.npmrc"), npm_config_globalconfig: join(root, "global.npmrc"),
    npm_config_cache: cache, npm_config_registry: "https://registry.npmjs.org/",
  };
  const npm = async (args: string[]) => {
    const started = performance.now();
    const cli = process.env.npm_execpath;
    if (!cli) throw new Error("Run the package scenario through npm");
    const result = await promisify(execFile)(process.execPath, [cli, ...args], { env, timeout: 60000 });
    console.log(JSON.stringify({ phase: `package-${args[0]}`, seconds: (performance.now() - started) / 1000 }));
    return result;
  };
  try {
    await npm(["pack", "--ignore-scripts", "--pack-destination", root]);
    await copyFile("package.json", join(root, "package.json"));
    await copyFile("package-lock.json", join(root, "package-lock.json"));
    await npm(["install", "--offline", "--omit=dev", "--prefix", root, "--ignore-scripts", "--no-audit", "--no-fund", join(root, "opencode-obsidian-memory-0.0.0.tgz")]);
    return { path: join(root, "node_modules", "opencode-obsidian-memory"), stop: () => rm(root, { recursive: true, force: true }) };
  } catch (error) {
    await rm(root, { recursive: true, force: true });
    throw error;
  }
}
