import Type from "typebox"

import {
  ConsolidationMetaSchema,
  NoteWrittenSchema,
  ObservationsConsolidatedSchema,
  ObservationsRecordedSchema,
  ObservationsRectifiedSchema,
  RectifyFailedSchema,
  UserWordsSchema,
} from "#src/usecases"

export const StoredObservationsSchema = Type.Object({
  type: Type.Literal("observations"),
  allPagesRead: Type.Optional(Type.Literal(true)),
  data: ObservationsRecordedSchema,
})

export const StoredConsolidatedSchema = Type.Object({
  type: Type.Literal("consolidated"),
  data: ObservationsConsolidatedSchema,
})

export const StoredConsolidationMetaSchema = Type.Object({
  type: Type.Literal("consolidation-meta"),
  data: ConsolidationMetaSchema,
})

export const StoredNoteWrittenSchema = Type.Object({
  type: Type.Literal("note-written"),
  data: NoteWrittenSchema,
})

export const StoredRectifiedSchema = Type.Object({
  type: Type.Literal("rectified"),
  data: ObservationsRectifiedSchema,
})

export const StoredUserWordsSchema = Type.Object({
  type: Type.Literal("user-words"),
  data: UserWordsSchema,
})

export const StoredRectifyFailedSchema = Type.Object({
  type: Type.Literal("rectify-failed"),
  data: RectifyFailedSchema,
})

export const StoredDiagnosticSchema = Type.Object({
  type: Type.Literal("diagnostic"),
  data: Type.Object(
    {
      source: Type.String(),
      status: Type.String(),
      length: Type.Integer({ minimum: 0 }),
      head: Type.String(),
      tail: Type.String(),
    },
    { additionalProperties: false },
  ),
})
