import { expect, it } from "vitest";
import { namesVault, vaultToolPaths } from "../../src/domain/guard.ts";

it("recognizes quoted absolute vault paths in shell commands without confusing siblings", () => {
  expect(namesVault('cat "/vault/global/Use pnpm.md"', "/vault/global", "/project", "linux")).toBe(true);
  expect(namesVault("cat /vault/global-other/file.md", "/vault/global", "/project", "linux")).toBe(false);
});

it("resolves named relative paths against the tool's real working directory", () => {
  expect(namesVault("./memory/Use pnpm.md", "/project/memory", "/project", "linux")).toBe(true);
  expect(namesVault("cat memory/*.md", "/project/memory", "/project", "linux")).toBe(true);
  expect(namesVault("type D:\\VAULT\\note.md", "d:/vault", "d:/project", "win32")).toBe(true);
});

it("extracts the public tool boundary without inspecting memory tool bodies as file commands", () => {
  expect(vaultToolPaths("read", { path: "/vault/note.md", offset: 10 })).toEqual(["/vault/note.md"]);
  expect(vaultToolPaths("patch", "*** Delete File: /vault/note.md")).toEqual(["*** Delete File: /vault/note.md"]);
  expect(vaultToolPaths("memory_add", { body: "The user mentioned /vault/note.md" })).toEqual([]);
});
