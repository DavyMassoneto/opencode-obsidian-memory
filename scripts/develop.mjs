import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const project = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), ".."));
if (realpathSync(process.cwd()) !== project) throw new Error("Run the development command in its own checkout");
const temporary = realpathSync(tmpdir());
const profile = join(temporary, "opencode", basename(project));
const home = join(profile, "home");
const config = join(profile, "config");
const cache = join(profile, "cache");
const temporaryFiles = join(profile, "tmp");
console.log(JSON.stringify({
  project, home, config, cache, tmp: temporaryFiles,
  database: ":memory:", npmRegistry: "https://registry.npmjs.org/",
}));
for (const directory of [profile, home, config, cache, temporaryFiles]) {
  let ancestor = temporary;
  for (const segment of relative(temporary, directory).split(sep)) {
    ancestor = join(ancestor, segment);
    const status = lstatSync(ancestor, { throwIfNoEntry: false });
    if (status?.isSymbolicLink() || (status && !status.isDirectory())) {
      throw new Error("Development profile contains a symlink or non-directory");
    }
  }
}
for (const directory of [home, config, cache, temporaryFiles]) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const resolved = relative(profile, realpathSync(directory));
  if (resolved === ".." || resolved.startsWith(`..${sep}`) || isAbsolute(resolved)) {
    throw new Error("Development profile escaped through a symlink");
  }
}
const [command, ...args] = process.argv.slice(2);
if (!command) throw new Error("A command is required");
const environment = {
  PATH: process.env.PATH,
  SystemRoot: process.env.SystemRoot,
  ComSpec: process.env.ComSpec,
  WINDIR: process.env.WINDIR,
  HOME: home,
  USERPROFILE: home,
  XDG_CONFIG_HOME: config,
  XDG_CACHE_HOME: cache,
  XDG_DATA_HOME: join(profile, "data"),
  XDG_STATE_HOME: join(profile, "state"),
  TMPDIR: temporaryFiles,
  TEMP: temporaryFiles,
  TMP: temporaryFiles,
  OPENCODE_CONFIG_DIR: join(config, "opencode"),
  OPENCODE_DB: ":memory:",
  OPENCODE_CREDENTIAL_HOME: process.env.HOME,
  OPENCODE_BIN: process.env.OPENCODE_BIN,
  DOCKER_HOST: process.env.DOCKER_HOST,
  OMNIROUTE_URL: process.env.OMNIROUTE_URL,
  OMNIROUTE_API_KEY: process.env.OMNIROUTE_API_KEY,
  TYPESAFE_API_KEY: process.env.TYPESAFE_API_KEY,
  npm_config_userconfig: join(config, "user.npmrc"),
  npm_config_globalconfig: join(config, "global.npmrc"),
  npm_config_cache: join(cache, "npm"),
  npm_config_registry: "https://registry.npmjs.org/",
};
const windowsNpm = process.platform === "win32" && (command === "npm" || command === "npm.cmd");
const npmCLI = windowsNpm ? process.env.npm_execpath ?? join(dirname(process.execPath), "node_modules", "npm", "bin", "npm-cli.js") : undefined;
if (npmCLI && !existsSync(npmCLI)) throw new Error("Node's npm CLI was not found");
const result = spawnSync(npmCLI ? process.execPath : command, npmCLI ? [npmCLI, ...args] : args, { cwd: project, env: environment, stdio: "inherit", timeout: 590000 });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
