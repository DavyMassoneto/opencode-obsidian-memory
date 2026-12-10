import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, realpath, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { expect, it } from "vitest";

async function withTemporaryRoot(use: (root: string) => Promise<void>) {
  const root = await mkdtemp(join(await realpath(tmpdir()), "develop-test-"));
  try {
    await use(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

function launch(root: string, command: string[]) {
  return spawnSync(process.execPath, ["scripts/develop.mjs", ...command], {
    cwd: resolve("."),
    env: { ...process.env, TMPDIR: root, TMP: root, TEMP: root },
    encoding: "utf8",
    timeout: 20000,
  });
}

it("refuses a redirected development profile before creating anything in its target", async () => {
  await withTemporaryRoot(async (root) => {
    const outside = join(root, "outside");
    await mkdir(outside);
    await mkdir(join(root, "opencode"));
    await symlink(outside, join(root, "opencode", basename(resolve("."))), "junction");
    const result = launch(root, [process.execPath, "--version"]);
    expect(result.status).not.toBe(0);
    expect(await readdir(outside)).toEqual([]);
  });
});

it("runs the command with its home and database confined to the temporary profile", async () => {
  await withTemporaryRoot(async (root) => {
    const probe = "console.log(JSON.stringify({ home: process.env.HOME, database: process.env.OPENCODE_DB }))";
    const result = launch(root, [process.execPath, "-e", probe]);
    expect(result.status).toBe(0);
    const reported = JSON.parse(result.stdout.trim().split("\n").at(-1) ?? "");
    expect(reported.database).toBe(":memory:");
    expect(reported.home.startsWith(join(root, "opencode"))).toBe(true);
    expect(await readdir(join(root, "opencode"))).toEqual([basename(resolve("."))]);
  });
});
