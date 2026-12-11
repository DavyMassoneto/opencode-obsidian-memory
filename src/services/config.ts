import { mkdir, open, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { containsPath, parseConfig, repairSettings, type Config, type Platform } from "../domain/config.ts";
import { canonicalPath } from "./paths.ts";

export * from "../domain/config.ts";
export * from "../domain/settings.ts";

export type ConfigSnapshot = { config: Config; revision: string } | { config: undefined; revision: undefined };
export type ConfigInspection =
  | { kind: "absent"; revision: undefined }
  | { kind: "valid"; revision: string; config: Config }
  | { kind: "invalid"; revision: string; parseable: boolean; problems: string[]; retained: Partial<Config> };

function fingerprint(source: string): string {
  return createHash("sha256").update(source).digest("hex");
}

export class Configuration {
  readonly path: string;

  constructor(readonly directory: string, readonly platform: Platform) {
    this.path = join(directory, "config.json");
  }

  async inspect(): Promise<ConfigInspection> {
    let source: string;
    try {
      source = await readFile(this.path, "utf8");
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return { kind: "absent", revision: undefined };
      throw error;
    }
    const revision = fingerprint(source);
    let value: unknown;
    try {
      value = JSON.parse(source);
    } catch {
      return { kind: "invalid", revision, parseable: false, problems: ["Configuration is not valid JSON"], retained: {} };
    }
    try {
      const config = parseConfig(value, this.platform, this.directory);
      await this.validatePaths(config);
      return { kind: "valid", revision, config };
    } catch (error) {
      return {
        kind: "invalid", revision, parseable: true,
        problems: [error instanceof Error ? error.message : "Configuration validation failed"],
        retained: repairSettings(value),
      };
    }
  }

  async read(): Promise<ConfigSnapshot> {
    let source: string;
    try {
      source = await readFile(this.path, "utf8");
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") {
        return { config: undefined, revision: undefined };
      }
      throw error;
    }
    const value: unknown = JSON.parse(source);
    const config = parseConfig(value, this.platform, this.directory);
    await this.validatePaths(config);
    return {
      config,
      revision: fingerprint(source),
    };
  }

  async publish(config: Config, expected: ConfigSnapshot["revision"]): Promise<ConfigSnapshot> {
    const validated = await this.validate(config);
    await mkdir(this.directory, { recursive: true });
    const lockPath = `${this.path}.lock`;
    const lock = await open(lockPath, "wx");
    try {
      let actual: string | undefined;
      try {
        actual = fingerprint(await readFile(this.path, "utf8"));
      } catch (error) {
        if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
      }
      if (actual !== expected) throw new Error("Configuration changed on disk");
      await writeFile(this.path, `${JSON.stringify(validated, null, 2)}\n`, {
        flag: expected === undefined ? "wx" : "w",
      });
    } finally {
      await lock.close();
      await unlink(lockPath);
    }
    return this.read();
  }

  async validate(value: unknown): Promise<Config> {
    const config = parseConfig(value, this.platform, this.directory);
    await this.validatePaths(config);
    return config;
  }

  private async validatePaths(config: Config): Promise<void> {
    const resolvedDirectory = await canonicalPath(this.directory);
    const resolvedIndex = await canonicalPath(join(this.directory, "index"));
    const resolvedConfig = await canonicalPath(this.path);
    const resolved = {
      ...config,
      global: { vault: await canonicalPath(config.global.vault) },
      projects: await Promise.all(config.projects.map(async (project) => ({
        ...project, vault: await canonicalPath(project.vault),
      }))),
    };
    parseConfig(resolved, this.platform, resolvedDirectory);
    for (const vault of [resolved.global.vault, ...resolved.projects.map((project) => project.vault)]) {
      if (
        containsPath(vault, resolvedConfig, this.platform) ||
        containsPath(vault, resolvedIndex, this.platform) ||
        containsPath(resolvedIndex, vault, this.platform)
      ) throw new Error("Configuration and index must stay outside vaults");
    }
  }
}
