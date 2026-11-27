import { DEFAULT_COMPACTION_AUTO, DEFAULT_KEEP_TOKENS } from "./constants.ts"
import type { CompactionDocument, CompactionSetting } from "./types.ts"

export function mergeCompactionSettings(documents: readonly CompactionDocument[]): CompactionSetting {
  const winning = documents.at(-1)
  if (!winning) return defaults()
  return { keepTokens: keepOf(winning), auto: autoOf(winning), from: winning.path }
}

function keepOf(document: CompactionDocument): number {
  if (typeof document.keepTokens === "number") return document.keepTokens
  return DEFAULT_KEEP_TOKENS
}

function autoOf(document: CompactionDocument): boolean {
  if (typeof document.auto === "boolean") return document.auto
  return DEFAULT_COMPACTION_AUTO
}

function defaults(): CompactionSetting {
  return { keepTokens: DEFAULT_KEEP_TOKENS, auto: DEFAULT_COMPACTION_AUTO }
}
