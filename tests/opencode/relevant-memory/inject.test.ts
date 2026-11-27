import { describe, expect, it } from "vitest"

import { injectAfter, lastUserPrompt, type RequestMessage } from "#src/opencode"

const messages: RequestMessage[] = [
  { role: "user", id: "m1", content: [{ type: "text", text: "first" }] },
  { role: "assistant", content: [{ type: "text", text: "answer" }] },
  { role: "user", id: "m2", content: [{ type: "text", text: "How do we deploy?" }] },
  { role: "assistant", content: [{ type: "text", text: "waiting" }] },
]

describe("lastUserPrompt", () => {
  it("finds the newest user message after the assistant turns", () => {
    expect(lastUserPrompt(messages)).toEqual({
      index: 2,
      prompt: { id: "m2", text: "How do we deploy?" },
    })
  })

  it("finds nothing when no user message is in the request", () => {
    expect(lastUserPrompt([{ role: "assistant", content: [{ type: "text", text: "hi" }] }])).toBeNull()
  })
})

describe("injectAfter", () => {
  it("places the memory right after the message it answers, inside the same array", () => {
    const request: RequestMessage[] = [...messages]

    injectAfter(request, 2, "Relevant long-term memory for this message.")

    expect(request).toHaveLength(messages.length + 1)
    expect(request[2]?.id).toBe("m2")
    expect(request[3]).toEqual({
      role: "user",
      content: [{ type: "text", text: "Relevant long-term memory for this message." }],
    })
    expect(request[4]?.role).toBe("assistant")
    expect(messages).toHaveLength(4)
  })
})
