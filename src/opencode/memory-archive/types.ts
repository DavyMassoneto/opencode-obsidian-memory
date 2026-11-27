import type { Info } from "@opencode/plugin/promise/tool"
import type { Schema } from "effect"

import type { MemoryArchiveInput } from "./schemas.ts"

export type MemoryArchiveParams = Schema.Schema.Type<typeof MemoryArchiveInput>

export type MemoryArchiveTool = Info<typeof MemoryArchiveInput>
