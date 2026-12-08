import { configSchema, type Config } from "./config.ts";

export function settingsRows(config: Config) {
  return [
    ["global.vault", config.global.vault],
    ["limits.maxBodyChars", String(config.limits.maxBodyChars)],
    ["limits.maxStatementChars", String(config.limits.maxStatementChars)],
    ["observer.model", `${config.observer.model.provider}/${config.observer.model.id}`],
    ["observer.thinking", config.observer.thinking],
    ["observer.chunkTokens", String(config.observer.chunkTokens)],
    ["observer.concurrency", String(config.observer.concurrency)],
    ["compaction.mapTokens", String(config.compaction.mapTokens)],
    ["consolidator.model", `${config.consolidator.model.provider}/${config.consolidator.model.id}`],
    ["consolidator.thinking", config.consolidator.thinking],
    ["consolidator.atPoolTokens", String(config.consolidator.atPoolTokens)],
    ["consolidator.poolTargetTokens", String(config.consolidator.poolTargetTokens)],
    ["consolidator.journeyTokens", String(config.consolidator.journeyTokens)],
    ["memoryAgent.model", `${config.memoryAgent.model.provider}/${config.memoryAgent.model.id}`],
    ["context.budgetChars", String(config.context.budgetChars)],
    ["embeddings", config.embeddings.provider],
    ["decisionModel.provider", config.decisionModel.provider],
    ["decisionModel.model", config.decisionModel.model],
    ...(config.decisionModel.provider === "laya" ? [
      ["decisionModel.endpoint", config.decisionModel.endpoint],
      ["decisionModel.maxTokens", String(config.decisionModel.maxTokens)],
      ["decisionModel.headMaxTokens", String(config.decisionModel.headMaxTokens)],
    ] : []),
    ["decisionModel.gateThreshold", String(config.decisionModel.gateThreshold ?? "none")],
    ["decisionModel.relevanceThreshold", String(config.decisionModel.relevanceThreshold ?? "none")],
  ].map(([key, value]) => {
    if (!key || value === undefined) throw new Error("Invalid setting descriptor");
    return { key, value };
  });
}

export function modelReference(value: string): Config["observer"]["model"] {
  const separator = value.indexOf("/");
  if (separator < 1) throw new Error("Use provider/model for a chat model");
  return configSchema.shape.observer.shape.model.parse({ provider: value.slice(0, separator), id: value.slice(separator + 1) });
}

export function changeSetting(current: Config, key: string, value: string): Config {
  const config = structuredClone(current);
  const [group, field] = key.split(".");
  if (group === "global" && field === "vault") config.global.vault = value;
  else if (group === "limits" && (field === "maxBodyChars" || field === "maxStatementChars")) config.limits[field] = Number(value);
  else if (group === "observer" && field === "model") config.observer.model = modelReference(value);
  else if (group === "observer" && field === "thinking") config.observer.thinking = configSchema.shape.observer.shape.thinking.parse(value);
  else if (group === "observer" && (field === "chunkTokens" || field === "concurrency")) config.observer[field] = Number(value);
  else if (group === "compaction" && field === "mapTokens") config.compaction.mapTokens = Number(value);
  else if (group === "consolidator" && field === "model") config.consolidator.model = modelReference(value);
  else if (group === "consolidator" && field === "thinking") config.consolidator.thinking = configSchema.shape.consolidator.shape.thinking.parse(value);
  else if (group === "consolidator" && (field === "atPoolTokens" || field === "poolTargetTokens" || field === "journeyTokens")) config.consolidator[field] = Number(value);
  else if (group === "memoryAgent" && field === "model") config.memoryAgent.model = modelReference(value);
  else if (group === "context" && field === "budgetChars") config.context.budgetChars = Number(value);
  else if (key === "embeddings") {
    if (value === "local") config.embeddings = { provider: "local", model: "Xenova/multilingual-e5-small" };
    else if (value === "openai") config.embeddings = { provider: "openai", model: "text-embedding-3-small" };
    else if (value === "google") config.embeddings = { provider: "google", model: "gemini-embedding-001" };
    else throw new Error("Unknown embeddings provider");
  } else if (group === "decisionModel" && field === "provider") {
    if (value === config.decisionModel.provider) return configSchema.parse(config);
    if (value === "typesafe") config.decisionModel = { provider: "typesafe", model: "jev-1.14.0" };
    else if (value === "laya") config.decisionModel = { provider: "laya", endpoint: "http://127.0.0.1:8000/v1/systemone", model: "multilingual", maxTokens: 8192, headMaxTokens: 192 };
    else throw new Error("Unknown decision provider");
  } else if (group === "decisionModel" && (field === "gateThreshold" || field === "relevanceThreshold")) {
    if (value === "none") delete config.decisionModel[field];
    else config.decisionModel[field] = Number(value);
  } else if (group === "decisionModel" && config.decisionModel.provider === "typesafe" && field === "model") config.decisionModel.model = value;
  else if (group === "decisionModel" && config.decisionModel.provider === "laya") {
    if (field === "endpoint") config.decisionModel.endpoint = value;
    else if (field === "maxTokens" || field === "headMaxTokens") config.decisionModel[field] = Number(value);
    else if (field !== "model" || value !== "multilingual") throw new Error("Unknown Laya setting");
  } else throw new Error("Unknown setting");
  return configSchema.parse(config);
}
