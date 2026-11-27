import type { Rpc } from "@opencode/plugin"
import { Schema } from "effect"

import { MEMORY_UI_RPC_ID } from "./constants.ts"
import {
  Acknowledged,
  AnswerInput,
  AskEventInput,
  ClientHelloInput,
  NotifyEventInput,
  StatusEventInput,
} from "./schemas.ts"

export {
  Acknowledged,
  AnswerInput,
  AskEventInput,
  ClientHelloInput,
  NotifyEventInput,
  StatusEventInput,
} from "./schemas.ts"

export function memoryUiDefinition(): Rpc.PortableDefinition {
  return {
    id: MEMORY_UI_RPC_ID,
    methods: {
      hello: { input: portable(ClientHelloInput), output: portable(Acknowledged) },
      answer: { input: portable(AnswerInput), output: portable(Acknowledged) },
    },
    events: {
      ask: { schema: eventSchema(AskEventInput) },
      notify: { schema: eventSchema(NotifyEventInput) },
      status: { schema: eventSchema(StatusEventInput) },
    },
  }
}

function portable<S extends Schema.Constraint>(schema: S): Rpc.PortableValueSchema {
  return Schema.toJsonSchemaDocument(schema).schema
}

function eventSchema<S extends Schema.Constraint>(schema: S): Rpc.PortableEventDefinition["schema"] {
  return { ...Schema.toJsonSchemaDocument(schema).schema, type: "object" }
}
