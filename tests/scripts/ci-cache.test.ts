import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, expect, it } from "vitest";
import { cleanDisk, vaultFixture } from "#test-helpers";

afterEach(cleanDisk);

it("exports the actual isolated npm content cache rather than the runner's unused default cache", async () => {
  const { root } = await vaultFixture();
  const output = join(root, "github-output");
  const exported = spawnSync(process.execPath, ["scripts/develop.mjs", process.execPath, "scripts/ci-cache.mjs", output], {
    cwd: resolve("."), encoding: "utf8", timeout: 10000,
  });
  expect(exported.status, exported.stderr).toBe(0);
  const npm = spawnSync(process.execPath, ["scripts/develop.mjs", "npm", "config", "get", "cache"], {
    cwd: resolve("."), encoding: "utf8", timeout: 10000,
  });
  expect(npm.status, npm.stderr).toBe(0);
  const actualCache = npm.stdout.trim().split(/\r?\n/u).at(-1);
  if (!actualCache) throw new Error("npm did not report its actual cache");
  expect(await readFile(output, "utf8")).toBe(`npm=${join(actualCache, "_cacache")}\n`);
});
