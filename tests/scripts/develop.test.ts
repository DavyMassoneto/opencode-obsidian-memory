import { spawnSync } from "node:child_process";
import { mkdir, readdir, symlink } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { afterEach, expect, it } from "vitest";
import { cleanDisk, vaultFixture } from "#test-helpers";

afterEach(cleanDisk);

it("refuses a redirected development profile before creating anything in its target", async () => {
  const { root } = await vaultFixture();
  const outside = join(root, "outside");
  await mkdir(outside);
  await mkdir(join(root, "opencode"));
  await symlink(outside, join(root, "opencode", basename(resolve("."))), "junction");
  const result = spawnSync(process.execPath, ["scripts/develop.mjs", process.execPath, "--version"], {
    cwd: resolve("."),
    env: { ...process.env, TMPDIR: root, TMP: root, TEMP: root },
    encoding: "utf8",
    timeout: 10000,
  });
  expect(result.status).not.toBe(0);
  expect(await readdir(outside)).toEqual([]);
});
