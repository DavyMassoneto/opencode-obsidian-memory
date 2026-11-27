import type { HelperCompletion } from "#src/opencode/completion"
import type { MemoryDataPaths } from "#src/opencode/paths"
import type { MemorySessionKeeper } from "#src/opencode/session"
import type { NotifyLevel, UiPort } from "#src/opencode/ui"
import type { Done } from "#src/shared"
import type {
  BlankFile,
  ChatModelReference,
  CompactionResolution,
  ConfigRepairDraft,
  ExportMemoryResult,
  ImportOmMemoryResult,
  MemoryConfig,
  PrepareOmImportResult,
  RegistrationContext,
  SettingChange,
  SettingsPreparation,
  SetupPreparation,
  VaultReport,
} from "#src/usecases"

export interface CommandWiring {
  paths: MemoryDataPaths
  sessions: MemorySessionKeeper
  workingFolder: string
  ui: CommandUi
  catalog: CatalogPort
  omLoaded: OmLoaded
  completion: HelperCompletion
  compaction: CompactionReport
}

export interface CatalogPort {
  chatModels(): Promise<ChatModelOption[]>
  inUse(sessionID: string): Promise<ChatModelReference | null>
  configured(provider: string): Promise<boolean>
  hasModel(model: ChatModelReference): Promise<boolean>
}

export interface CatalogDomain {
  models(): Promise<readonly CatalogModel[]>
  providerActive(id: string): Promise<boolean>
  sessionModel(sessionID: string): Promise<ChatModelReference | null>
}

export interface CatalogModel {
  providerID: string
  id: string
  type: string | null
  enabled: boolean
  cost: readonly ModelCostEntry[]
}

export interface ModelCostEntry {
  input: number
  output: number
}

export interface ChatModelOption {
  reference: ChatModelReference
  cost: ModelCosts | null
}

export interface ModelCosts {
  input: number
  output: number
}

export interface CommandUi {
  select(sessionID: string, title: string, options: readonly string[]): Promise<string | null>
  input(sessionID: string, title: string, value: string): Promise<string | null>
  confirm(sessionID: string, title: string, message: string): Promise<boolean>
  notify(sessionID: string, message: string, level: NotifyLevel): Promise<void>
  status(sessionID: string, text: string | null): Promise<void>
}

export interface CurrentModel {
  provider?: string
  id?: string
}

export interface ModelChoice {
  label: string
  reference: ChatModelReference
  current: boolean
}

export interface VaultStep {
  snapshot: SetupPreparation["snapshot"]
  draft: ConfigRepairDraft
}

export interface SettingLine {
  label: string
  edit: LineEdit
}

export type LineEdit = (env: SettingsEnv) => Promise<void>

export type VaultChanger = () => Promise<void>

export type OmLoaded = () => Promise<boolean>

export type CompactionReport = () => Promise<CompactionResolution>

export interface CommandSources {
  paths: MemoryDataPaths
  sessions: MemorySessionKeeper
  workingFolder: string
  port: UiPort
  catalog: CatalogDomain
  omLoaded: OmLoaded
  completion: HelperCompletion
  compaction: CompactionReport
}

export interface SettingsEnv {
  sessionID: string
  ui: CommandUi
  catalog: CatalogPort
  deps: SettingsDeps
  context: RegistrationContext
  state: SettingsPreparation
}

export interface SettingsDeps {
  changeGlobalVault(): Promise<void>
}

export interface Saving {
  change: SettingChange
  what: string
  reload: boolean
}

export type ObserverThinking = MemoryConfig["observer"]["thinking"]

export interface ThinkingEditSpec {
  title: string
  what: string
  role: "observer" | "consolidator"
  current: ObserverThinking
}

export interface EmbeddingChoice {
  value: MemoryConfig["embeddings"]
  label: string
}

export interface ModelEditSpec {
  title: string
  what: string
  kind: "observerModel" | "consolidatorModel" | "agentModel"
  current: CurrentModel
}

export type NumberChange = (value: number) => SettingChange

export interface NumberEditSpec {
  title: string
  what: string
  kind: "threshold" | "count"
  current: string
  change: NumberChange
  clear: SettingChange | null
}

export interface ModelListing {
  data: readonly ModelRecord[]
}

export interface ModelRecord {
  providerID: string
  id: string
  type?: string
  enabled: boolean
  cost: readonly CostRecord[]
}

export interface CostRecord {
  input: number
  output: number
}

export interface ProviderListing {
  data: readonly ProviderRecord[]
}

export interface ProviderRecord {
  id: string
  activation: string
}

export interface SessionListing {
  model?: ModelRefRecord
}

export interface ModelRefRecord {
  providerID: string
  id: string
}

export interface PluginListing {
  list(): Promise<PluginCatalog>
}

export interface PluginCatalog {
  data: readonly PluginRecord[]
}

export interface PluginRecord {
  id?: string
}

export interface CatalogSources {
  models(): Promise<ModelListing>
  providers(): Promise<ProviderListing>
  session(sessionID: string): Promise<SessionListing>
}

export interface BlankTarget {
  vault: VaultReport["vault"]
  blank: BlankFile
}

export interface ExportSucceeded {
  succeeded: true
}

export type ExportFailure = Exclude<ExportMemoryResult, ExportSucceeded>

export type ImportFailure = Exclude<PrepareOmImportResult | ImportOmMemoryResult, Done>
