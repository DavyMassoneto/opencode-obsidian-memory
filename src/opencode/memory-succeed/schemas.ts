import { Schema } from "effect"

import { MEMORY_SCOPE_LITERALS, NOTE_TYPE_LITERALS } from "#src/opencode/vocabulary"

export const MemorySucceedInput = Schema.Struct({
  vault: Schema.Literals(MEMORY_SCOPE_LITERALS).annotate({
    description: "global: about the user. project: about this project. The vault the old note was read from.",
  }),
  path: Schema.String.annotate({ description: "The old note's path, exactly as read with memory_get." }),
  folder: Schema.String.annotate({
    description: "Subject folder of the new note, in English, from general to specific. Reuse a folder that exists.",
  }),
  statement: Schema.String.annotate({
    description: "The new note's name, in English: one short statement saying what is true now.",
  }),
  type: Schema.Literals(NOTE_TYPE_LITERALS).annotate({ description: "The kind of memory of the new note." }),
  body: Schema.String.annotate({ description: "The full detail of the new note, in English. Never empty." }),
  dontForget: Schema.Boolean.annotate({
    description: "true only when the new note must be loaded in every session.",
  }),
})
