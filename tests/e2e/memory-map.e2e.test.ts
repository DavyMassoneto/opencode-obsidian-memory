import { expect, test } from "vitest"

import { memoryFixture, messageText, startConversation, startOpencodeServer, writeVaultNote } from "#test-helpers"

const DEPLOY_NOTE = "Deploy on Fridays"
const EDITOR_NOTE = "Choose an editor theme"

test("the memory map reaches the model and names the notes memory_search can find", async () => {
  const server = await startOpencodeServer()
  const fixture = await memoryFixture(server)
  await writeVaultNote(fixture, DEPLOY_NOTE, "Deploy releases on Fridays only.", false)
  await writeVaultNote(fixture, EDITOR_NOTE, "Use the dark theme.", false)

  const conversation = await startConversation(server.client, server.directory)
  const answered = await conversation.ask(
    "Without calling any tool: list the titles of the memory notes you can see in your context, one per line. " +
      "Then say which tool reads one of them.",
  )
  const text = answered.map((message) => messageText(message)).join("\n")
  expect(text).toContain(DEPLOY_NOTE)
  expect(text).toContain(EDITOR_NOTE)
  expect(text.toLowerCase()).toContain("memory_get")

  await conversation.close()
})
