import type { Info } from "@opencode/plugin/promise/tool"
import type { Schema } from "effect"

import type { MemorySucceedInput } from "./schemas.ts"

export type MemorySucceedParams = Schema.Schema.Type<typeof MemorySucceedInput>

export type MemorySucceedTool = Info<typeof MemorySucceedInput>
