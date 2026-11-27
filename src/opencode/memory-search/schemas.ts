import { Schema } from "effect"

import { MEMORY_SEARCH_SCOPE_LITERALS } from "#src/opencode/vocabulary"

export const MemorySearchInput = Schema.Struct({
  query: Schema.String.check(Schema.isMinLength(1)).annotate({ description: "Words to look for, in English." }),
  vault: Schema.Literals(MEMORY_SEARCH_SCOPE_LITERALS).annotate({
    description: "global: about the user. project: about this project. both: search the two, each on its own.",
  }),
})
