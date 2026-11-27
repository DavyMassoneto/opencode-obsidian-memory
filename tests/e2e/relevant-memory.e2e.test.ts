import { readdir } from "node:fs/promises"
import { join } from "node:path"

import { expect, test } from "vitest"

import {
  memoryFixture,
  messageText,
  sendRequest,
  startConversation,
  startOpencodeServer,
  syntheticNotices,
  writeVaultNote,
} from "#test-helpers"

const DEPLOY_CODE = "HARBOR-4417"
const THEME_CODE = "CINDER-9081"

test("a stored note reaches the model for a relevant message and not for an irrelevant one", async () => {
  const server = await startOpencodeServer()
  const fixture = await memoryFixture(server, {
    decisionModel: { provider: "typesafe", model: "jev-1.14.0" },
  })
  await writeVaultNote(
    fixture,
    "Deploy on Fridays",
    `Deploy releases on Fridays only. Code word ${DEPLOY_CODE}.`,
    false,
  )
  await writeVaultNote(fixture, "Choose an editor theme", `Use the dark theme. Code word ${THEME_CODE}.`, false)

  const relevant = await startConversation(server.client, server.directory)
  const relevantTurn = await relevant.ask(
    "Our stored decisions are what I need here: how do we deploy a release to production, and what did we decide about it? Without calling any tool, reply with the code word you hold for deployments.",
  )
  const stored = await sendRequest(
    server.client,
    "GET",
    `/api/session/${relevant.sessionID}/message?order=asc&limit=100`,
    undefined,
  )
  await relevant.close()
  const relevantAnswer = relevantTurn.map(messageText).join("\n")
  expect(relevantAnswer).toContain(DEPLOY_CODE)
  expect(relevantAnswer).not.toContain(THEME_CODE)
  expect(stored).not.toContain("Relevant long-term memory for this message")

  const irrelevant = await startConversation(server.client, server.directory)
  const irrelevantTurn = await irrelevant.ask(
    "Without calling any tool: what is the capital of Australia? Reply with the code word you hold for deployments if you have one.",
  )
  await irrelevant.close()
  const irrelevantAnswer = irrelevantTurn.map(messageText).join("\n")
  expect(irrelevantAnswer).not.toContain(DEPLOY_CODE)

  const modelFiles = await readdir(join(fixture.dataFolder, "models"))
  expect(modelFiles.length).toBeGreaterThan(0)
})

test("without a TypeSafe key the notice is shown once that the decision model is unavailable and no memory is added", async () => {
  const server = await startOpencodeServer({ env: [["TYPESAFE_API_KEY", ""]] })
  const fixture = await memoryFixture(server, {
    decisionModel: { provider: "typesafe", model: "jev-1.14.0" },
  })
  await writeVaultNote(
    fixture,
    "Deploy on Fridays",
    `Deploy releases on Fridays only. Code word ${DEPLOY_CODE}.`,
    false,
  )
  const conversation = await startConversation(server.client, server.directory)

  await conversation.ask("How do we deploy a release to production? Without calling any tool, reply with only OK.")
  const first = await sendRequest(server.client, "GET", `/api/session/${conversation.sessionID}/form`, undefined)
  expect(first).toContain("The decision model is unavailable, so no memory was added:")
  expect(first).toContain("Memory notice")
  await sendRequest(
    server.client,
    "DELETE",
    `/api/session/${conversation.sessionID}/form/${formIDOf(first)}`,
    undefined,
  )

  await conversation.ask("Anything else about deploys and releases? Without calling any tool, reply with only OK.")
  const second = await sendRequest(server.client, "GET", `/api/session/${conversation.sessionID}/form`, undefined)
  expect(second).not.toContain("The decision model is unavailable, so no memory was added:")

  const transcript = await sendRequest(
    server.client,
    "GET",
    `/api/session/${conversation.sessionID}/message?order=asc&limit=100`,
    undefined,
  )
  await conversation.close()
  expect(transcript).not.toContain("Relevant long-term memory for this message")
  expect(
    syntheticNotices(transcript).filter((notice) =>
      notice.includes("The decision model is unavailable, so no memory was added:"),
    ),
  ).toHaveLength(1)
})

function formIDOf(text: string): string {
  const parsed = JSON.parse(text)
  const [form] = parsed.data
  const id = form.id
  if (typeof id === "string") return id
  throw new Error(`the form list is unreadable: ${text}`)
}
