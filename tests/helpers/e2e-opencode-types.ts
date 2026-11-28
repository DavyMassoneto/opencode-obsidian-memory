import type { Static } from "typebox"

import type {
  AssistantMessageSchema,
  EventSchema,
  PluginInfoSchema,
  SessionMessageSchema,
  TextPartSchema,
  ToolPartSchema,
} from "./e2e-opencode-schemas.ts"

export type PluginInfo = Static<typeof PluginInfoSchema>

export type OpencodeEvent = Static<typeof EventSchema>

export type SessionMessage = Static<typeof SessionMessageSchema>

export type AssistantMessage = Static<typeof AssistantMessageSchema>

export type ToolPart = Static<typeof ToolPartSchema>

export type TextPart = Static<typeof TextPartSchema>

export interface Conversation {
  readonly sessionID: string
  ask(text: string): Promise<AssistantMessage[]>
  close(): Promise<void>
}

export interface ObservedCall {
  readonly name: string
  readonly status: string
  readonly text: string
  readonly error: string
}

export interface EventStream {
  next(): Promise<OpencodeEvent>
  close(): Promise<void>
}

export type EventMatch = (event: OpencodeEvent) => boolean

export type EventResolve = (event: OpencodeEvent) => void

export type EventReject = (error: Error) => void

export interface EventWaiter {
  readonly resolve: EventResolve
  readonly reject: EventReject
}

export interface OpencodeClient {
  readonly baseUrl: string
  readonly authorization: string
  readonly directory: string
}

export interface OpencodeServerOptions {
  readonly modelBaseUrl?: string
  readonly env?: ReadonlyArray<readonly [string, string]>
  readonly home?: string
  readonly directory?: string
  readonly databasePath?: string
}

export interface OpencodeServer {
  readonly client: OpencodeClient
  readonly directory: string
  readonly home: string
  readonly configDirectory: string
  readonly packageDirectory: string
  stop(): Promise<void>
}

export interface ServerInfo {
  readonly baseUrl: string
  readonly password: string
}

export interface ProviderConfiguration {
  readonly name: string
  readonly env: string[]
  readonly package: string
  readonly settings?: BaseUrlSettings
  readonly models: ProviderModels | DecisionModels
}

export interface OpencodeConfiguration {
  readonly plugins: string[]
  readonly model?: string
  readonly providers?: ProviderConfigurations
}

export interface ProviderConfigurations {
  readonly omniroute: ProviderConfiguration
  readonly typesafe: ProviderConfiguration
}

export interface BaseUrlSettings {
  readonly baseURL: string
}

export interface ProviderModels {
  readonly "cc/claude-haiku-5-5": ProviderModel
  readonly "opencode-go/deepseek-v4.1-flash": ProviderModel
  readonly "cc/claude-sonnet-5-5": ProviderModel
}

export interface DecisionModels {
  readonly "jev-1.14.0": ProviderModel
  readonly "jev-1.13": ProviderModel
}

export interface ProviderModel {
  readonly name: string
  readonly package: string
  readonly type?: string
  readonly limit: ModelLimit
}

export interface ModelLimit {
  readonly context: number
  readonly output: number
}

export interface StoredCycleEntry {
  readonly key: string
  readonly type: string
  readonly value: string
}

export interface StoredObservationsEntry {
  readonly key: string
  readonly fromId: string
  readonly coversUpToId: string
  readonly ids: string[]
}

export interface StoredConsolidatedEntry {
  readonly key: string
  readonly observationIds: string[]
}

export interface StoredConsolidationMetaEntry {
  readonly key: string
  readonly observationIds: string[]
  readonly notes: number
}

export interface StoredNoteEntry {
  readonly key: string
  readonly vault: string
  readonly path: string
  readonly observationIds: string[]
}

export interface StoredRectifiedEntry {
  readonly key: string
  readonly recordId: string
  readonly origins: string[]
}

export interface StoredRectifyFailedEntry {
  readonly key: string
  readonly recordId: string
  readonly problem: string
}

export interface StoredDiagnosticEntry {
  readonly key: string
  readonly source: string
  readonly status: string
  readonly length: number
  readonly head: string
  readonly tail: string
}

export interface CycleRecordsSummary {
  readonly observations: ReadonlyArray<StoredObservationsEntry>
  readonly consolidated: ReadonlyArray<StoredConsolidatedEntry>
  readonly meta: ReadonlyArray<StoredConsolidationMetaEntry>
  readonly notes: ReadonlyArray<StoredNoteEntry>
  readonly rectified: ReadonlyArray<StoredRectifiedEntry>
  readonly rectifyFailed: ReadonlyArray<StoredRectifyFailedEntry>
  readonly diagnostics: ReadonlyArray<StoredDiagnosticEntry>
  readonly userWords: number
}
