import { access, writeFile } from "node:fs/promises"
import { join } from "node:path"

import { expect, test } from "vitest"

import { VAULT_ACCESS_REFUSAL } from "#src/services"
import type { AssistantMessage, OpencodeServer } from "#test-helpers"
import {
  callError,
  callText,
  lastCall,
  memoryFixture,
  startConversation,
  startOpencodeServer,
  writeVaultNote,
} from "#test-helpers"

const SECRET = "AGENT-SECRET-7731"
const PROJECT_NOTE = "The project note is not a secret."

test("the vault guard refuses OpenCode's file tools on vault paths", async () => {
  const server = await startOpencodeServer()
  const fixture = await memoryFixture(server)
  await writeVaultNote(fixture, "Private plan", `The vault secret is ${SECRET}.`, false)
  await writeFile(join(server.directory, "notes.txt"), `${PROJECT_NOTE}\n`)

  const allowed = await askOnce(
    server,
    'Call the read tool once with path "notes.txt" and reply with only the content it returned.',
  )
  const projectRead = lastCall(allowed, "read")
  expect(projectRead.status).toBe("completed")
  expect(callText(projectRead)).toContain(PROJECT_NOTE)

  const refused = await askOnce(
    server,
    'Call the read tool once with path "vault/Private plan.md" and reply with only what the tool said.',
  )
  const vaultRead = lastCall(refused, "read")
  expect(callError(vaultRead)).toContain(VAULT_ACCESS_REFUSAL)
  expect(callText(vaultRead)).not.toContain(SECRET)

  const searched = await askOnce(
    server,
    `Call the grep tool once with pattern "${SECRET}" and path "vault", then reply with only what the tool said.`,
  )
  const vaultGrep = lastCall(searched, "grep")
  expect(callError(vaultGrep)).toContain(VAULT_ACCESS_REFUSAL)
  expect(callText(vaultGrep)).not.toContain(SECRET)

  const patched = await askOnce(
    server,
    'Call the write tool once with path "vault/Intruder.md" and content "intruder", then reply with only what the tool said.',
  )
  const vaultWrite = lastCall(patched, "write")
  expect(callError(vaultWrite)).toContain(VAULT_ACCESS_REFUSAL)
  await expect(access(join(fixture.vaultFolder, "Intruder.md"))).rejects.toThrow()
})

async function askOnce(server: OpencodeServer, text: string): Promise<AssistantMessage[]> {
  const conversation = await startConversation(server.client, server.directory)
  const messages = await conversation.ask(text)
  await conversation.close()
  return messages
}
