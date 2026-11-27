import { Schema } from "effect"

import { MEMORY_SCOPE_LITERALS, NOTE_TYPE_LITERALS } from "#src/opencode/vocabulary"

export const MemoryAddInput = Schema.Struct({
  scope: Schema.Literals(MEMORY_SCOPE_LITERALS).annotate({
    description: "global: about the user. project: about this project. If unsure, ask the user before calling.",
  }),
  folder: Schema.String.annotate({
    description:
      "Subject folder in English, from general to specific (typescript/testing). Reuse a folder that already exists.",
  }),
  statement: Schema.String.annotate({
    description:
      "The note name, in English: one short statement saying exactly what the note says (Use pnpm, never npm).",
  }),
  type: Schema.Literals(NOTE_TYPE_LITERALS).annotate({ description: "The kind of memory." }),
  body: Schema.String.annotate({ description: "The full detail, in English. Never empty." }),
  dontForget: Schema.Boolean.annotate({ description: "true only when it must be loaded in every session." }),
})

export const SavedNoteSchema = Schema.Struct({
  vault: Schema.Literals(MEMORY_SCOPE_LITERALS),
  path: Schema.String,
})
