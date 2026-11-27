import { expect, test } from "vitest"

import {
  callsOf,
  callText,
  lastCall,
  memoryFixture,
  startConversation,
  startOpencodeServer,
  toolParts,
} from "#test-helpers"

const NOTE = "deployment/Deploy on Fridays.md"

test("a note the assistant saves through the code mode tool is named by the call the transcript keeps", async () => {
  const server = await startOpencodeServer()
  await memoryFixture(server)
  const conversation = await startConversation(server.client, server.directory)

  const saved = await conversation.ask(
    "Call the execute tool with a script that calls the memory_add tool once, with scope global, folder " +
      'deployment, statement "Deploy on Fridays", type rule and body "Deploy releases on Fridays only." ' +
      "dontForget false. Then reply with only the tool result.",
  )
  const executed = saved.flatMap((message) => toolParts(message)).filter((part) => part.name === "execute")
  expect(executed.length).toBeGreaterThan(0)
  const inner = executed.flatMap((part) => {
    const calls = part.state.metadata?.toolCalls
    if (!calls) return []
    return calls
  })
  expect(inner.map((call) => `${call.tool}:${call.status}`)).toContain("memory_add:completed")
  const noted = lastCall(saved, "memory_add")
  expect(noted.status).toBe("completed")
  expect(callText(noted)).toContain(NOTE)
  expect(callsOf(saved, "memory_add").length).toBeGreaterThan(0)

  await conversation.close()
})
