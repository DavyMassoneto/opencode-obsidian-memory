import type { ChatModelReference } from "#src/usecases"
import type { CatalogDomain, CatalogModel, CatalogPort, ChatModelOption, ModelCostEntry, ModelCosts } from "./types.ts"

export function catalogOf(domain: CatalogDomain): CatalogPort {
  return {
    chatModels: async () => modelOptionsOf(await domain.models()),
    inUse: (sessionID) => domain.sessionModel(sessionID),
    configured: (provider) => domain.providerActive(provider),
    hasModel: async (model) => containsModel(await domain.models(), model),
  }
}

export function modelOptionsOf(models: readonly CatalogModel[]): ChatModelOption[] {
  const options: ChatModelOption[] = []
  for (const model of models) {
    if (!model.enabled) continue
    if (typeof model.type === "string" && model.type !== "chat") continue
    options.push({ reference: { provider: model.providerID, id: model.id }, cost: costOf(model.cost) })
  }
  return options
}

function costOf(entries: readonly ModelCostEntry[]): ModelCosts | null {
  const first = entries.at(0)
  if (!first) return null
  return { input: first.input, output: first.output }
}

function containsModel(models: readonly CatalogModel[], model: ChatModelReference): boolean {
  return models.some((entry) => entry.providerID === model.provider && entry.id === model.id)
}
