import { posix, win32 } from "node:path";
import { z } from "zod";

const nonblank = z.string().trim().min(1);
const positive = z.number().int().positive();
const absolutePath = nonblank.refine(
  (value) => posix.isAbsolute(value) || win32.isAbsolute(value),
  "must be an absolute path",
);
const model = z.strictObject({ provider: nonblank, id: nonblank });
const thinking = z.enum(["off", "minimal", "low", "medium", "high", "xhigh", "max"]);
const cutoffs = {
  gateThreshold: z.number().min(0).max(1).optional(),
  relevanceThreshold: z.number().min(0).max(1).optional(),
};

const observer = z.strictObject({
  model, thinking, chunkTokens: positive, concurrency: positive,
});
const compaction = z.strictObject({ mapTokens: positive });
const consolidator = z.strictObject({
  model, thinking, atPoolTokens: positive, poolTargetTokens: positive, journeyTokens: positive,
});

export const configSchema = z.strictObject({
  global: z.strictObject({ vault: absolutePath }),
  projects: z.array(z.strictObject({ name: nonblank, folder: absolutePath, vault: absolutePath })),
  limits: z.strictObject({ maxBodyChars: positive, maxStatementChars: positive }),
  observer,
  compaction,
  consolidator,
  memoryAgent: z.strictObject({ model }),
  context: z.strictObject({ budgetChars: positive }),
  embeddings: z.union([
    z.strictObject({ provider: z.literal("local"), model: z.literal("Xenova/multilingual-e5-small") }),
    z.strictObject({ provider: z.literal("openai"), model: z.literal("text-embedding-3-small") }),
    z.strictObject({ provider: z.literal("google"), model: z.literal("gemini-embedding-001") }),
  ]),
  decisionModel: z.union([
    z.strictObject({ provider: z.literal("typesafe"), model: z.string().regex(/^jev-\d+\.\d+\.\d+$/), ...cutoffs }),
    z.strictObject({
      provider: z.literal("laya"),
      endpoint: z.url(),
      model: z.literal("multilingual"),
      maxTokens: z.number().int().min(1).max(8192),
      headMaxTokens: z.number().int().min(1).max(8191),
      ...cutoffs,
    }),
  ]),
});

export type Config = z.infer<typeof configSchema>;
export type Platform = "linux" | "darwin" | "win32";

function field(value: unknown, key: string): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (!descriptor || !("value" in descriptor)) return undefined;
  const result: unknown = descriptor.value;
  return result;
}

function retain<T>(value: unknown, schema: z.ZodType<T>): T | undefined {
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

export function repairSettings(value: unknown): Partial<Config> {
  const observed = field(value, "observer");
  const consolidated = field(value, "consolidator");
  const observedModel = retain(field(observed, "model"), model) ??
    (observed === undefined ? retain(field(field(value, "capture"), "model"), model) : undefined);
  const consolidatedModel = retain(field(consolidated, "model"), model) ?? observedModel;
  const limits = field(value, "limits");
  const compacted = field(value, "compaction");
  return {
    global: retain(field(value, "global"), configSchema.shape.global),
    projects: retain(field(value, "projects"), configSchema.shape.projects),
    limits: limits === undefined ? undefined : {
      maxBodyChars: retain(field(limits, "maxBodyChars"), positive) ?? 1000,
      maxStatementChars: retain(field(limits, "maxStatementChars"), positive) ?? 100,
    },
    observer: observedModel ? {
      model: observedModel,
      thinking: retain(field(observed, "thinking"), thinking) ?? "low",
      chunkTokens: retain(field(observed, "chunkTokens"), positive) ?? 10000,
      concurrency: retain(field(observed, "concurrency"), positive) ?? 4,
    } : undefined,
    consolidator: consolidatedModel ? {
      model: consolidatedModel,
      thinking: retain(field(consolidated, "thinking"), thinking) ?? "medium",
      atPoolTokens: retain(field(consolidated, "atPoolTokens"), positive) ?? 15000,
      poolTargetTokens: retain(field(consolidated, "poolTargetTokens"), positive) ?? 10000,
      journeyTokens: retain(field(consolidated, "journeyTokens"), positive) ?? 1000,
    } : undefined,
    compaction: compacted === undefined && !observedModel ? undefined : {
      mapTokens: retain(field(compacted, "mapTokens"), positive) ?? 2000,
    },
    memoryAgent: retain(field(value, "memoryAgent"), configSchema.shape.memoryAgent),
    context: field(value, "context") === undefined ? undefined : {
      budgetChars: retain(field(field(value, "context"), "budgetChars"), positive) ?? 12000,
    },
    embeddings: retain(field(value, "embeddings"), configSchema.shape.embeddings),
    decisionModel: retain(field(value, "decisionModel"), configSchema.shape.decisionModel),
  };
}

const compatibleSchema = configSchema.extend({
  capture: z.strictObject({ model }).optional(),
  observer: observer.optional(),
  consolidator: consolidator.optional(),
  compaction: compaction.extend({ atContextTokens: z.number().optional() }).optional(),
  limits: configSchema.shape.limits.extend({ maxNotesPerFolder: z.number().optional() }),
});

function migrateConfig(value: unknown): Config {
  const compatible = compatibleSchema.parse(value);
  const observed = compatible.observer ?? (compatible.capture
    ? { model: compatible.capture.model, thinking: "low" as const, chunkTokens: 10000, concurrency: 4 }
    : undefined);
  if (compatible.observer && compatible.capture) throw new Error("capture is not a known field with observer");
  const compacted = compatible.compaction ?? (compatible.capture ? { mapTokens: 2000 } : undefined);
  const consolidated = compatible.consolidator ?? (observed ? {
    model: observed.model, thinking: "medium" as const,
    atPoolTokens: 15000, poolTargetTokens: 10000, journeyTokens: 1000,
  } : undefined);
  const { capture, limits, compaction: oldCompaction, ...rest } = compatible;
  return configSchema.parse({
    ...rest,
    limits: { maxBodyChars: limits.maxBodyChars, maxStatementChars: limits.maxStatementChars },
    observer: observed,
    compaction: compacted ? { mapTokens: compacted.mapTokens } : undefined,
    consolidator: consolidated,
  });
}

export function parseConfig(value: unknown, platform: Platform, privateDirectory: string): Config {
  const config = migrateConfig(value);
  const names = new Set<string>();
  const folders = new Set<string>();
  const vaults = [config.global.vault, ...config.projects.map((project) => project.vault)];
  for (const project of config.projects) {
    const name = project.name.toLowerCase();
    const folder = normalizedPath(project.folder, platform);
    if (names.has(name)) throw new Error(`Duplicate project name: ${project.name}`);
    if (folders.has(folder)) throw new Error(`Duplicate project folder: ${project.folder}`);
    names.add(name);
    folders.add(folder);
  }
  for (const [index, vault] of vaults.entries()) {
    if (
      containsPath(vault, `${privateDirectory}/config.json`, platform) ||
      containsPath(vault, `${privateDirectory}/index`, platform) ||
      containsPath(`${privateDirectory}/index`, vault, platform)
    ) {
      throw new Error("Configuration and index must stay outside vaults");
    }
    for (const other of vaults.slice(index + 1)) {
      if (containsPath(vault, other, platform) || containsPath(other, vault, platform)) {
        throw new Error(`Vaults overlap: ${vault} and ${other}`);
      }
    }
  }
  const decision = config.decisionModel;
  if (decision.provider === "laya") {
    const endpoint = new URL(decision.endpoint);
    if (
      !["http:", "https:"].includes(endpoint.protocol) ||
      !["127.0.0.1", "[::1]"].includes(endpoint.hostname) ||
      endpoint.pathname !== "/v1/systemone" ||
      endpoint.username || endpoint.password || endpoint.search || endpoint.hash
    ) throw new Error("Laya endpoint must be a credential-free loopback /v1/systemone URL");
    if (decision.headMaxTokens >= decision.maxTokens) {
      throw new Error("Laya headMaxTokens must be less than maxTokens");
    }
  }
  return config;
}

export function containingProject(config: Config, directory: string, platform: Platform) {
  return config.projects
    .filter((project) => containsPath(project.folder, directory, platform))
    .sort((left, right) => normalizedPath(right.folder, platform).length - normalizedPath(left.folder, platform).length)[0];
}

export function normalizedPath(path: string, platform: Platform): string {
  const normalized = (platform === "win32" ? win32 : posix).normalize(path)
    .replaceAll("\\", "/").replace(/\/+$/, "");
  return platform === "linux" ? normalized : normalized.toLowerCase();
}

export function containsPath(parent: string, child: string, platform: Platform): boolean {
  const base = normalizedPath(parent, platform);
  const target = normalizedPath(child, platform);
  return target === base || target.startsWith(`${base}/`);
}

export function setupConfig(vault: string, observerModel: Config["observer"]["model"], memoryModel: Config["memoryAgent"]["model"]): Config {
  return {
    global: { vault }, projects: [],
    limits: { maxBodyChars: 1000, maxStatementChars: 100 },
    observer: { model: observerModel, thinking: "low", chunkTokens: 10000, concurrency: 4 },
    compaction: { mapTokens: 2000 },
    consolidator: {
      model: observerModel, thinking: "medium", atPoolTokens: 15000,
      poolTargetTokens: 10000, journeyTokens: 1000,
    },
    memoryAgent: { model: memoryModel }, context: { budgetChars: 12000 },
    embeddings: { provider: "local", model: "Xenova/multilingual-e5-small" },
    decisionModel: { provider: "typesafe", model: "jev-1.14.0" },
  };
}
