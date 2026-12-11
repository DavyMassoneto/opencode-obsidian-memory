import { z } from "zod";
import { posix, win32 } from "node:path";
import { containsPath, normalizedPath, type Platform } from "./config.ts";

const fileInput = z.object({
  path: z.string().optional(),
  filePath: z.string().optional(),
  directory: z.string().optional(),
  command: z.string().optional(),
  patch: z.string().optional(),
  patchText: z.string().optional(),
});
const shellInput = z.object({ command: z.string(), workdir: z.string().optional() });

export function shellInvocation(input: unknown) {
  const parsed = shellInput.parse(input);
  const commands = parsed.command.split(/[;|\n()`]/);
  const paths = commands.flatMap((command) => {
    const tokens = Array.from(command.matchAll(/"([^"]+)"|'([^']+)'|([^\s"'`]+)/g), (match) => match[1] ?? match[2] ?? match[3] ?? "");
    const executable = tokens.shift()?.toLowerCase();
    if (["echo", "printf", "write-output", "write-host"].includes(executable ?? "")) return [];
    return tokens.filter((token) => !token.startsWith("-"));
  });
  const redirected = Array.from(parsed.command.matchAll(/[<>]+\s*(?:"([^"]+)"|'([^']+)'|([^\s;&|]+))/g), (match) => match[1] ?? match[2] ?? match[3] ?? "");
  return { ...parsed, paths: [...paths, ...redirected] };
}

export function vaultToolPaths(tool: string, input: unknown): string[] {
  if (!["read", "write", "edit", "grep", "glob", "shell", "patch"].includes(tool)) return [];
  if (typeof input === "string") return [input];
  const parsed = fileInput.parse(input);
  return Object.values(parsed).filter((value): value is string => value !== undefined);
}

export function namesVault(text: string, vault: string, directory: string, platform: Platform, candidates = pathCandidates(text)): boolean {
  const root = normalizedPath(vault, platform).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const normalized = text.replaceAll("\\", "/");
  const source = platform === "linux" ? normalized : normalized.toLowerCase();
  if (new RegExp(`(^|[\\s"'=:(])${root}(?=$|[/\\s"'\`;)])`).test(source)) return true;
  const paths = platform === "win32" ? win32 : posix;
  return candidates.some((candidate) => containsPath(vault, paths.resolve(directory, candidate), platform));
}

export function pathCandidates(text: string): string[] {
  return [
    text,
    ...Array.from(text.matchAll(/"([^"]+)"|'([^']+)'|([^\s"'`;|()<>]+)/g), (match) => match[1] ?? match[2] ?? match[3] ?? ""),
    ...Array.from(text.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm), (match) => match[1] ?? ""),
  ];
}
