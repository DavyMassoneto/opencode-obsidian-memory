import { Schema } from "effect"

import { MEMORY_SCOPE_LITERALS } from "#src/opencode/vocabulary"

export const MemoryArchiveInput = Schema.Struct({
  vault: Schema.Literals(MEMORY_SCOPE_LITERALS).annotate({
    description: "global: about the user. project: about this project. The vault the note was read from.",
  }),
  path: Schema.String.annotate({ description: "The note's path, exactly as read with memory_get." }),
})
