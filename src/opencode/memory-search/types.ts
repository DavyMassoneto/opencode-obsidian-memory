import type { Info } from "@opencode/plugin/promise/tool"
import type { Schema } from "effect"

import type { MemorySearchInput } from "./schemas.ts"

export type MemorySearchParams = Schema.Schema.Type<typeof MemorySearchInput>

export type MemorySearchTool = Info<typeof MemorySearchInput>
