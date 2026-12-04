export const TOOL_OUTPUT_MAX_CHARS = 1_250

export const CHECKPOINT_PREFIX = "<conversation-checkpoint>"

export const COMPACTION_STARTED = "Memory is compacting the session: the context reached its limit."

export const COMPACTION_DONE = "Memory compacted the session."

export const COMPACTION_NOT_DONE = "Memory could not compact the session:"

export const COMPACTION_FALLBACK =
  "Memory had no observations for the start of this session yet, so OpenCode compacted it on its own."

export const COMPACTION_FAILED =
  "Memory could not build the compaction block, so OpenCode compacted the session on its own:"

export const COMPACTION_MISMATCH =
  "Memory built the summary for a different part of the session than OpenCode kept, so the summary may not match the messages that stayed."

export const BOUNDARY_KEY_HEAD = "session/"

export const BOUNDARY_KEY_MIDDLE = "/compaction-boundaries/"

export const BOUNDARY_KEY_DIGITS = 6
