import { Schema } from "effect"

import { MEMORY_SCOPE_LITERALS, NOTE_TYPE_LITERALS } from "#src/opencode/vocabulary"

export const MemoryUpdateInput = Schema.Struct({
  vault: Schema.Literals(MEMORY_SCOPE_LITERALS).annotate({
    description: "global: about the user. project: about this project. The vault the note was read from.",
  }),
  path: Schema.String.annotate({
    description: "The note's path, exactly as read with memory_get. A new name needs a new note, not an update.",
  }),
  body: Schema.String.annotate({ description: "The full new body, in English. Never empty." }),
  type: Schema.optionalKey(Schema.Literals(NOTE_TYPE_LITERALS)).annotate({
    description: "Only when the kind of memory changes; leave out to keep it.",
  }),
  dontForget: Schema.optionalKey(Schema.Boolean).annotate({
    description: "true to load it in every session, false to stop; leave out to keep it.",
  }),
})
