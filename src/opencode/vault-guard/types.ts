import type { ToolBeforeEvent } from "#src/opencode/vault-guard-request"

export type VaultGuardHandler = (event: ToolBeforeEvent) => Promise<void>
