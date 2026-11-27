import type { RpcDomain } from "@opencode/plugin/promise/rpc"
import type { SessionDomain } from "@opencode/plugin/promise/session"
import type { ToolDomain } from "@opencode/plugin/promise/tool"

export type UiClient = "tui" | "gui"

export interface ClientHello {
  client: UiClient
  instance: string
  sessionID: string
}

export type AskKind = "select" | "input" | "confirm"

export type NotifyLevel = "info" | "warning" | "error"

export interface AskOption {
  value: string
  title: string
}

export interface PortQuestion {
  sessionID: string
  kind: AskKind
  title: string
  message: string
  options: readonly AskOption[]
}

export interface AskRequest extends PortQuestion {
  requestID: string
  target: string
}

export type RawAnswer = string | boolean | null

export interface SeenClient {
  hello: ClientHello
  seen: number
}

export type AnswerResolver = (value: RawAnswer) => void

export interface PendingAnswer {
  resolve: AnswerResolver
}

export interface AcceptedAnswer {
  ok: true
  value: RawAnswer
}

export interface RefusedAnswer {
  ok: false
}

export type ValidatedAnswer = AcceptedAnswer | RefusedAnswer

export interface UiPort {
  ask(question: PortQuestion): Promise<RawAnswer>
  notify(sessionID: string, message: string, level: NotifyLevel): Promise<void>
  status(sessionID: string, text: string | null): Promise<void>
}

export interface UiHost {
  targetFor(sessionID: string): ClientHello | null
  askOverRpc(request: AskRequest): Promise<RawAnswer>
  askOverForm(question: PortQuestion): Promise<RawAnswer>
  notifyOverRpc(sessionID: string, message: string, level: NotifyLevel): Promise<boolean>
  statusOverRpc(sessionID: string, text: string | null): Promise<boolean>
  notifyInSession(sessionID: string, message: string, level: NotifyLevel): Promise<void>
}

export interface FormOption {
  label: string
}

export interface FormQuestion {
  question: string
  header: string
  options: FormOption[]
}

export interface QuestionToolInput {
  questions: FormQuestion[]
}

export interface NotifyEvent {
  sessionID: string
  message: string
  level: NotifyLevel
}

export interface DesktopToast {
  title: string
  variant: "default" | "error"
}

export interface StatusEvent {
  sessionID: string
  text: string | null
}

export type AskQuestions = (sessionID: string, input: QuestionToolInput) => Promise<string[][]>

export type PostNotice = (sessionID: string, message: string, level: NotifyLevel) => Promise<void>

export type ClientLookup = (sessionID: string) => boolean

export type AskEmitter = (event: AskRequest) => Promise<void>

export type NotifyEmitter = (event: NotifyEvent) => Promise<void>

export type StatusEmitter = (event: StatusEvent) => Promise<void>

export interface UiHostEvents {
  emitAsk: AskEmitter
  emitNotify: NotifyEmitter
  emitStatus: StatusEmitter
  askQuestions: AskQuestions
  postNotice: PostNotice
  hasClient: ClientLookup
}

export interface AskQuestionsOptions {
  signal?: AbortSignal
}

export type UiRegistration = Awaited<ReturnType<RpcDomain["register"]>>

export interface UiDomain {
  rpc: RpcDomain
  tool: ToolDomain
  session: Pick<SessionDomain, "synthetic">
}

export interface MemoryUi {
  port: UiPort
  dispose(): Promise<void>
}
