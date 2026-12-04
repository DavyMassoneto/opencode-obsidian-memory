import { Schema } from "effect"

export const CheckpointMetadataSchema = Schema.Struct({
  objectives: Schema.Array(
    Schema.Struct({
      sourceId: Schema.String,
      quote: Schema.String,
      evidence: Schema.String,
    }),
  ),
  updates: Schema.optional(
    Schema.Array(
      Schema.Struct({
        sourceId: Schema.String,
        quote: Schema.String,
        evidence: Schema.String,
      }),
    ),
  ),
})

export const CompactionMetadataSchema = Schema.Struct({
  keepID: Schema.optional(Schema.String),
  boundary: Schema.optional(Schema.String),
  coveredThrough: Schema.optional(Schema.String),
  checkpoint: Schema.optional(CheckpointMetadataSchema),
})
