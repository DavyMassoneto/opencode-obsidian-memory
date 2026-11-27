import type { ToolHooks } from "@opencode/plugin/promise/tool"

export type ToolBeforeEvent = ToolHooks["execute.before"]

export type GuardInput = ToolBeforeEvent["input"]
