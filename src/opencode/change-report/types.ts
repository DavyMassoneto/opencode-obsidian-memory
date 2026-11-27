import type { ToolAnswer } from "#src/opencode/tool-response"
import type { Done } from "#src/shared"
import type { ArchiveMemoryResult, SucceedMemoryResult, UpdateMemoryResult } from "#src/usecases"

export type ChangeFailure = Exclude<UpdateMemoryResult | ArchiveMemoryResult | SucceedMemoryResult, Done>

export type ChangeAnswer = ToolAnswer
