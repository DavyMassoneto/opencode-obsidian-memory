import { realpath } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

export async function canonicalPath(path: string): Promise<string> {
  let current = path;
  const suffix: string[] = [];
  for (;;) {
    try {
      return join(await realpath(current), ...suffix);
    } catch (error) {
      if (
        !(error instanceof Error && "code" in error &&
          ["ENOENT", "ENOTDIR", "ENAMETOOLONG"].includes(String(error.code)))
      ) throw error;
      const parent = dirname(current);
      if (parent === current) throw error;
      suffix.unshift(basename(current));
      current = parent;
    }
  }
}
