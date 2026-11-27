import type { ChatModelReference } from "#src/usecases"
import type {
  CatalogDomain,
  CatalogModel,
  CatalogSources,
  ModelListing,
  ModelRecord,
  OmLoaded,
  PluginListing,
  PluginRecord,
  ProviderListing,
  SessionListing,
} from "./types.ts"

export function catalogDomain(sources: CatalogSources): CatalogDomain {
  return {
    models: async () => catalogModelsOf(await sources.models()),
    providerActive: async (id) => providerActive(await sources.providers(), id),
    sessionModel: async (sessionID) => sessionModelOf(await sources.session(sessionID)),
  }
}

export function catalogModelsOf(listing: ModelListing): CatalogModel[] {
  return listing.data.map((model) => ({
    providerID: model.providerID,
    id: model.id,
    type: typeOf(model),
    enabled: model.enabled,
    cost: model.cost.map((entry) => ({ input: entry.input, output: entry.output })),
  }))
}

export function omLoadedOf(plugins: PluginListing): OmLoaded {
  return async () => {
    for (const plugin of (await plugins.list()).data) {
      if (idOf(plugin).includes("observational-memory")) return true
    }
    return false
  }
}

function typeOf(model: ModelRecord): string | null {
  if (typeof model.type === "string") return model.type
  return null
}

function idOf(plugin: PluginRecord): string {
  if (typeof plugin.id === "string") return plugin.id
  return ""
}

function providerActive(listing: ProviderListing, id: string): boolean {
  for (const provider of listing.data) {
    if (provider.id !== id) continue
    return provider.activation !== "disabled"
  }
  return false
}

function sessionModelOf(session: SessionListing): ChatModelReference | null {
  if (!session.model) return null
  return { provider: session.model.providerID, id: session.model.id }
}
