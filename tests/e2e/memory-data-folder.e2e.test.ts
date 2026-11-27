import { readdir } from "node:fs/promises"

import { expect, test } from "vitest"

import {
  callText,
  lastCall,
  memoryFixture,
  startConversation,
  startOpencodeServer,
  writeVaultNote,
} from "#test-helpers"

test("the plugin reads its vault configuration from the data folder inside OpenCode's config folder", async () => {
  const server = await startOpencodeServer()
  const fixture = await memoryFixture(server)
  await writeVaultNote(fixture, "Deploy on Fridays", "Deploy releases on Fridays only.", false)
  const conversation = await startConversation(server.client, server.directory)
  const messages = await conversation.ask(
    'Call memory_search once with query "Deploy" and vault "global", then reply with only its result.',
  )
  await conversation.close()

  const call = lastCall(messages, "memory_search")
  expect(call.status).toBe("completed")
  expect(callText(call)).toContain("global · Deploy on Fridays.md · rule")

  const indexFiles = await readdir(fixture.indexPath)
  expect(indexFiles.some((name) => name.endsWith(".sqlite"))).toBe(true)
})
