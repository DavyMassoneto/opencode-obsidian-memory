import { Value } from "typebox/value"

import type { CompletionPort } from "#src/services"
import { e2eCredentials } from "./e2e-credentials.ts"
import { ChatCompletionSchema } from "./e2e-opencode-schemas.ts"

const MAX_OUTPUT_TOKENS = 4_000

export function omnirouteCompletion(model: string): CompletionPort {
  const credentials = e2eCredentials()
  return async (request) => {
    const response = await fetch(`${credentials.url}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${credentials.apiKey}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: request.system },
          { role: "user", content: request.data },
        ],
        max_tokens: MAX_OUTPUT_TOKENS,
      }),
      signal: request.signal,
    })
    const text = await response.text()
    if (!response.ok) return { status: "error", error: `OmniRoute answered ${response.status}: ${text.slice(0, 300)}` }
    const parsed = JSON.parse(text)
    if (!Value.Check(ChatCompletionSchema, parsed))
      return { status: "error", error: `OmniRoute answered ${text.slice(0, 300)}` }
    const content = parsed.choices[0]?.message.content
    if (typeof content !== "string") return { status: "empty" }
    if (content.length === 0) return { status: "empty" }
    return { status: "completed", text: content }
  }
}
