import type { SessionDomain } from "@opencode/plugin/promise/session"

import type { ChatModelReference, CompletionPort, CompletionRequest } from "#src/usecases"

export interface HelperCompletionRequest {
  title: string
  model: ChatModelReference
  parentID: string
}

export type CompletionReply = Awaited<ReturnType<CompletionPort>>

export interface SteeredRequest {
  system: string
  thinking: CompletionRequest["thinking"]
}

export interface CompletionTask {
  readonly complete: CompletionPort
  close(): Promise<void>
}

export interface HelperCompletion {
  open(request: HelperCompletionRequest): Promise<CompletionTask>
}

export type CompletionSessionDomain = Pick<SessionDomain, "create" | "remove" | "generate" | "hook">

export type SessionListEntry = Awaited<ReturnType<SessionDomain["list"]>>["data"][number]

export type HelperSessionDomain = Pick<SessionDomain, "list" | "remove">

export interface CompletionDomain {
  session: CompletionSessionDomain
}
