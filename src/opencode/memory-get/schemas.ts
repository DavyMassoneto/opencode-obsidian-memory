import { Schema } from "effect"

import { MEMORY_SCOPE_LITERALS } from "#src/opencode/vocabulary"

export const MemoryGetInput = Schema.Struct({
  vault: Schema.Literals(MEMORY_SCOPE_LITERALS).annotate({
    description: "global: about the user. project: about this project.",
  }),
  path: Schema.String.annotate({
    description: 'Path inside the vault, as memory_search shows it: a note, a folder, or "" for the vault root.',
  }),
})
