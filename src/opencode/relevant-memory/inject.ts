import type { LastUserPrompt, RequestMessage } from "./types.ts"

export function lastUserPrompt(messages: readonly RequestMessage[]): LastUserPrompt | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    if (!message) continue
    if (message.role !== "user") continue
    return { index, prompt: { id: idOf(message), text: textOf(message) } }
  }
  return null
}

export function injectAfter(messages: RequestMessage[], index: number, text: string): void {
  const injected: RequestMessage = { role: "user", content: [{ type: "text", text }] }
  messages.splice(index + 1, 0, injected)
}

export function promptKey(prompt: LastUserPrompt["prompt"]): string {
  if (typeof prompt.id === "string") return prompt.id
  return prompt.text
}

function idOf(message: RequestMessage): string | null {
  if (typeof message.id === "string") return message.id
  return null
}

function textOf(message: RequestMessage): string {
  const texts: string[] = []
  for (const part of message.content) {
    if (part.type === "text") texts.push(part.text)
  }
  return texts.join("\n")
}
