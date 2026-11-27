import type { Info } from "@opencode/plugin/promise/tool"
import type { Schema } from "effect"

import type { Done } from "#src/shared"
import type { AddMemoryResult } from "#src/usecases"
import type { MemoryAddInput } from "./schemas.ts"

export type MemoryAddParams = Schema.Schema.Type<typeof MemoryAddInput>

export type AddRefusal = Exclude<AddMemoryResult, Done>

export type MemoryAddTool = Info<typeof MemoryAddInput>

export type MemoryAddResponse = Awaited<ReturnType<MemoryAddTool["execute"]>>
