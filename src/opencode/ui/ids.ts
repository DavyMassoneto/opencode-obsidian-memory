import type { CallID } from "@opencode/plugin/promise/tool"
import { CallID as CallIDSchema } from "@opencode/plugin/promise/tool"
import type { ID as AgentID } from "@opencode/schema/agent"
import { ID as AgentIDSchema } from "@opencode/schema/agent"
import type { ID as SessionID } from "@opencode/schema/session"
import { ID as SessionIDSchema } from "@opencode/schema/session"
import { Schema } from "effect"

import { FORM_AGENT_ID } from "./constants.ts"

export function sessionIDOf(text: string): SessionID {
  return Schema.decodeUnknownSync(SessionIDSchema)(text)
}

export function formAgentID(): AgentID {
  return Schema.decodeUnknownSync(AgentIDSchema)(FORM_AGENT_ID)
}

export function formCallID(): CallID {
  return Schema.decodeUnknownSync(CallIDSchema)(`call_${crypto.randomUUID()}`)
}
