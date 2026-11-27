import { Schema } from "effect"

export const ExecutedToolCallSchema = Schema.Struct({
  tool: Schema.String,
  status: Schema.String,
  input: Schema.optional(Schema.Record(Schema.String, Schema.Json)),
})

export const ExecutedCallsSchema = Schema.Struct({
  toolCalls: Schema.Array(ExecutedToolCallSchema),
})
