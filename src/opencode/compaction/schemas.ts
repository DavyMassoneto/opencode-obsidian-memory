import { Schema } from "effect"

export const CompactionMetadataSchema = Schema.Struct({
  keepID: Schema.optional(Schema.String),
  boundary: Schema.optional(Schema.String),
  coveredThrough: Schema.optional(Schema.String),
})
