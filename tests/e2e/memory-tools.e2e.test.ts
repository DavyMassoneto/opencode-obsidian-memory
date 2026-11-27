import { access, readFile } from "node:fs/promises"
import { join } from "node:path"

import { expect, test } from "vitest"

import { callText, lastCall, memoryFixture, startConversation, startOpencodeServer } from "#test-helpers"

const NOTE = "deployment/Deploy on Fridays.md"
const SUCCESSOR = "deployment/Deploy on Thursdays.md"

test("the agent saves, finds, reads, changes, replaces and retires a memory with the six tools", async () => {
  const server = await startOpencodeServer()
  const fixture = await memoryFixture(server)
  const conversation = await startConversation(server.client, server.directory)

  const added = await conversation.ask(
    'Call memory_add once with scope "global", folder "deployment", statement "Deploy on Fridays", type "rule", body "Deploy releases on Fridays only.", dontForget false. Then reply with only the tool result.',
  )
  const addCall = lastCall(added, "memory_add")
  expect(addCall.status).toBe("completed")
  expect(callText(addCall)).toContain("Saved in ")
  expect(callText(addCall)).toContain(NOTE)
  const saved = await readFile(join(fixture.vaultFolder, NOTE), "utf8")
  expect(saved).toContain("Deploy releases on Fridays only.")

  const searched = await conversation.ask(
    'Call memory_search once with query "Deploy" and vault "global", then reply with only its result.',
  )
  const searchCall = lastCall(searched, "memory_search")
  expect(searchCall.status).toBe("completed")
  expect(callText(searchCall)).toContain(`global · ${NOTE} · rule`)

  const read = await conversation.ask(
    `Call memory_get once with vault "global" and path "${NOTE}", then reply with only its result.`,
  )
  const getCall = lastCall(read, "memory_get")
  expect(getCall.status).toBe("completed")
  expect(callText(getCall)).toContain("Deploy releases on Fridays only.")

  const updated = await conversation.ask(
    `Call memory_update once with vault "global", path "${NOTE}" and body "Deploy releases on Thursdays only.", then reply with only the tool result.`,
  )
  const updateCall = lastCall(updated, "memory_update")
  expect(updateCall.status).toBe("completed")
  expect(callText(updateCall)).toContain("Updated in ")
  expect(callText(updateCall)).toContain(NOTE)
  const rewritten = await readFile(join(fixture.vaultFolder, NOTE), "utf8")
  expect(rewritten).toContain("Deploy releases on Thursdays only.")

  const refreshed = await conversation.ask(
    `Call memory_get once with vault "global" and path "${NOTE}", then reply with only its result.`,
  )
  expect(lastCall(refreshed, "memory_get").status).toBe("completed")

  const replaced = await conversation.ask(
    `Call memory_succeed once with vault "global", path "${NOTE}", folder "deployment", statement "Deploy on Thursdays", type "rule", body "Deploy releases on Thursdays only.", dontForget false, then reply with only the tool result.`,
  )
  const succeedCall = lastCall(replaced, "memory_succeed")
  expect(succeedCall.status).toBe("completed")
  expect(callText(succeedCall)).toContain("Replaced in ")
  await expect(access(join(fixture.vaultFolder, "archive", NOTE))).resolves.toBeUndefined()
  await expect(access(join(fixture.vaultFolder, SUCCESSOR))).resolves.toBeUndefined()

  const reread = await conversation.ask(
    `Call memory_get once with vault "global" and path "${SUCCESSOR}", then reply with only its result.`,
  )
  expect(lastCall(reread, "memory_get").status).toBe("completed")

  const archived = await conversation.ask(
    `Call memory_archive once with vault "global" and path "${SUCCESSOR}", then reply with only the tool result.`,
  )
  const archiveCall = lastCall(archived, "memory_archive")
  expect(archiveCall.status).toBe("completed")
  expect(callText(archiveCall)).toContain("Archived in ")
  expect(callText(archiveCall)).toContain(`archive/${SUCCESSOR}`)
  await expect(access(join(fixture.vaultFolder, "archive", SUCCESSOR))).resolves.toBeUndefined()

  await conversation.close()
})
