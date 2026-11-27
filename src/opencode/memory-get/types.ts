import type { Info } from "@opencode/plugin/promise/tool"
import type { Schema } from "effect"

import type { MemoryGetInput } from "./schemas.ts"

export type MemoryGetParams = Schema.Schema.Type<typeof MemoryGetInput>

export type MemoryGetTool = Info<typeof MemoryGetInput>
