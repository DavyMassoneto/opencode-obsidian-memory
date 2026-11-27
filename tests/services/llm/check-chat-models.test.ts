import { describe, expect, it } from "vitest"

import type { ChatModelCheck, ChatModelPort } from "#src/services"
import { checkChatModels } from "#src/services"

interface Probe {
  provider: string
  id: string
}

const reference: Probe = { provider: "omniroute", id: "cc/claude-haiku-5-5" }

const available: ChatModelPort<Probe> = {
  find: (provider, id) => ({ provider, id }),
  configured: () => true,
  auth: async () => ({ ok: true }),
}

function problemOf(check: ChatModelCheck | undefined): string {
  if (!check) return ""
  if ("problem" in check) return check.problem
  return ""
}

describe("checkChatModels", () => {
  it("names OpenCode when the catalog does not register the model", async () => {
    const checks = await checkChatModels([reference], { ...available, find: () => undefined })

    expect(checks[0]?.status).toBe("model-not-found")
    expect(problemOf(checks[0])).toBe("Model omniroute/cc/claude-haiku-5-5 is not registered in OpenCode")
  })

  it("reports a model whose provider has no credentials", async () => {
    const checks = await checkChatModels([reference], { ...available, configured: () => false })

    expect(checks[0]?.status).toBe("no-credentials")
    expect(problemOf(checks[0])).toBe('No API key found for "omniroute"')
  })

  it("passes a registered model whose credentials resolve", async () => {
    const checks = await checkChatModels([reference], available)

    expect(checks[0]?.status).toBe("ok")
  })
})
