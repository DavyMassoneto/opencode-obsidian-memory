import { expect, test } from "vitest"

import { memoryFixture, messageText, startConversation, startOpencodeServer, writeVaultNote } from "#test-helpers"

const BODY = "Deploy releases on Fridays only at 19:07 UTC."

test("the Don't forget notes reach the model in the system prompt", async () => {
  const server = await startOpencodeServer()
  const fixture = await memoryFixture(server)
  await writeVaultNote(fixture, "Deploy on Fridays", BODY, true)
  const conversation = await startConversation(server.client, server.directory)
  const messages = await conversation.ask(
    'Without calling any tool, quote verbatim the note bodies listed under the heading "Don\'t forget notes:" of your system prompt.',
  )
  await conversation.close()

  const answer = messages.map(messageText).join("\n")
  expect(answer).toContain(BODY)
})
