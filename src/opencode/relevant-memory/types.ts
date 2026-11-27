import type { SessionContext, SessionHooks } from "@opencode/plugin/promise/session"

export type RequestMessage = SessionContext["messages"][number]

export type ContextMemoryEvent = SessionHooks["context"]

export interface UserPrompt {
  id: string | null
  text: string
}

export interface LastUserPrompt {
  index: number
  prompt: UserPrompt
}

export interface TurnMemory {
  key: string
  text: string | null
}
