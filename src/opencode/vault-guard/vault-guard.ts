import { hostPathPlatform } from "#src/opencode/paths"
import { accessRequestsOf } from "#src/opencode/vault-guard-request"
import { checkVaultAccess } from "#src/usecases"
import type { VaultGuardHandler } from "./types.ts"

export function vaultGuardHandler(configPath: string, home: string, cwd: string): VaultGuardHandler {
  return async (event) => {
    for (const request of accessRequestsOf(event, cwd)) {
      const decision = await checkVaultAccess({
        configPath,
        cwd,
        home,
        platform: hostPathPlatform(process.platform),
        request,
      })
      if (decision.succeeded) continue
      throw new Error(decision.problems.join(" "))
    }
  }
}
