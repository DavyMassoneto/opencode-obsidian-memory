import type { Info } from "@opencode/plugin/promise/tool"
import type { Schema } from "effect"

import type { MemoryUpdateInput } from "./schemas.ts"

export type MemoryUpdateParams = Schema.Schema.Type<typeof MemoryUpdateInput>

export type MemoryUpdateTool = Info<typeof MemoryUpdateInput>
