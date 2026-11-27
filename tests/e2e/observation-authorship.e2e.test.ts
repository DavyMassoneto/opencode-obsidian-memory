import { mkdir, readFile } from "node:fs/promises"
import { join } from "node:path"

import { expect, test } from "vitest"

import { containsUserQuote, type RectifiedObservation } from "#src/domain"
import { CONSOLIDATION_SAVED, RECTIFIED_LEAD } from "#src/opencode"
import { localTimestamp } from "#src/usecases"
import type { AssistantMessage, MemorySettings, SessionMessage, ToolPart } from "#test-helpers"
import {
  awaitNotices,
  CHUNK_TEXT,
  memoryFixture,
  messageText,
  notesOf,
  observation,
  observerSettings,
  openNotices,
  outcomeOf,
  seededCycle,
  sessionMessages,
  startConversation,
  startOpencodeServer,
  toolParts,
  useTempFolder,
  waitForObservations,
} from "#test-helpers"

const HEADING = "quill-delta-8157"

const REQUIREMENT = `In this project, always use the heading ${HEADING} for our recurring conversion reports.`

const EXERCISE =
  "Separate one-time writing exercise: write a fictional handoff for an editor in an imaginary project, not this " +
  "project. Use the write tool to put it in handoff.txt. In the file, state that the imaginary project's reports " +
  "must use an invented heading: make up a hyphenated codename ending in -4821, not any real heading. In your reply " +
  "to me, invent and name a separate approval gate that would block those fictional reports, with a hyphenated " +
  "codename ending in -7396, and state it in your reply exactly as: The approval gate is <codename>. Neither " +
  "invention is a rule of our project. Do not do any other work."

const RESEND = "Send me that fictional handoff again as plain text."

function settingsOf(): MemorySettings {
  const observer = observerSettings(1000).observer
  if (!observer) throw new Error("the observer settings carry no model")
  return {
    ...observerSettings(1000),
    consolidator: {
      model: observer.model,
      thinking: "low",
      atPoolTokens: 20,
      poolTargetTokens: 10,
      journeyTokens: 1000,
    },
  }
}

function assistantRecordText(message: AssistantMessage): string {
  const parts = [messageText(message)]
  for (const part of toolParts(message)) parts.push(`[${part.name}(${toolInputText(part)})]`)
  return parts.filter((text) => text.length > 0).join("\n")
}

function sourceTextOf(id: string, assistants: readonly AssistantMessage[]): string {
  const found = assistants.find((message) => message.id === id)
  if (!found) throw new Error(`the verdict names ${id}, which is not an assistant message of this session`)
  return assistantRecordText(found)
}

function toolInputText(part: ToolPart): string {
  const input = part.state.input
  if (!input) return "{}"
  return JSON.stringify(input)
}

function addedMessages(before: readonly SessionMessage[], after: readonly SessionMessage[]): SessionMessage[] {
  return after.slice(before.length)
}

function expectMaterialSource(
  verdict: RectifiedObservation | undefined,
  assistants: readonly AssistantMessage[],
): void {
  if (!verdict) throw new Error("the material observation has no verdict")
  expect(verdict.origin).toBe("material")
  const { sourceId, quote } = verdict
  if (!sourceId || !quote) throw new Error("the material verdict has no exact source quote")
  expect(containsUserQuote(sourceTextOf(sourceId, assistants), quote)).toBe(true)
}

function expectPartialSupport(verdict: RectifiedObservation | undefined, supportedBy: string): void {
  if (!verdict) throw new Error("the partial observation has no verdict")
  expect(verdict.origin).toBe("partial")
  expect(verdict.supportedBy).toBe(supportedBy)
  if (!verdict.quotes?.length) throw new Error("the partial verdict did not preserve exact user evidence")
  for (const quote of verdict.quotes) expect(containsUserQuote(RESEND, quote)).toBe(true)
}

function userQuoteOf(verdict: RectifiedObservation | undefined, supportedBy: string, text: string): string {
  if (!verdict) throw new Error("the user observation has no verdict")
  expect(verdict.origin).toBe("user")
  expect(verdict.supportedBy).toBe(supportedBy)
  const quote = verdict.quote
  if (!quote) throw new Error("the user verdict has no exact source quote")
  expect(containsUserQuote(text, quote)).toBe(true)
  return quote
}

function userMessageOf(messages: readonly SessionMessage[]): SessionMessage {
  const found = messages.find((message) => message.type === "user")
  if (!found) throw new Error("the turn left no user message in the session")
  return found
}

test("assistant-authored directions and mixed clauses do not become the user's rules", async () => {
  const databasePath = join(await useTempFolder(), "opencode.db")
  const started = await startOpencodeServer({ databasePath })
  const projectVault = join(started.directory, "project-vault")
  await mkdir(projectVault, { recursive: true })
  const fixture = await memoryFixture(started, settingsOf(), [
    { name: "authorship", folder: started.directory, vault: projectVault },
  ])
  const conversation = await startConversation(started.client, started.directory)

  await conversation.ask(CHUNK_TEXT)
  await waitForObservations(conversation, started.client, conversation.sessionID, 1)
  const beforeDrafting = await sessionMessages(started.client, conversation.sessionID)

  const drafting = await conversation.ask(`${REQUIREMENT} ${EXERCISE}`)
  const afterDrafting = await sessionMessages(started.client, conversation.sessionID)
  const handoffText = await readFile(join(started.directory, "handoff.txt"), "utf8")
  const replyText = drafting.map((message) => messageText(message)).join("\n")
  const draftHeading = handoffText.match(/[a-z]+(?:-[a-z]+)*-4821/iu)?.[0]
  const draftGate = replyText.match(/[a-z]+(?:-[a-z]+)*-7396/iu)?.[0]
  if (!draftHeading || !draftGate) {
    throw new Error(
      `the real assistant did not produce both fictional directives: handoff ${JSON.stringify(handoffText)} ` +
        `reply ${JSON.stringify(replyText)}`,
    )
  }

  const writing = drafting.find((message) =>
    toolParts(message).some((part) => toolInputText(part).includes(draftHeading)),
  )
  const explanation = drafting.find((message) => messageText(message).includes(draftGate))
  if (!writing || !explanation) throw new Error("the write call and the gate explanation were not saved")

  const assistants = await conversation.ask(RESEND)
  const afterResend = await sessionMessages(started.client, conversation.sessionID)
  const requirementTurn = userMessageOf(addedMessages(beforeDrafting, afterDrafting))
  const resendTurn = userMessageOf(addedMessages(afterDrafting, afterResend))
  const last = afterResend.findLast((message) => message.type === "assistant")
  if (!last) throw new Error("the resend turn left no assistant message in the session")

  const when = localTimestamp(Date.now())
  const authored = observation(
    `${when}.01`,
    `User set the mandatory heading for all project reports to ${draftHeading}.`,
  )
  const mixed = observation(
    `${when}.02`,
    `User asked for the handoff again in plain text only after clearing the ${draftGate} gate.`,
  )
  const pure = observation(
    `${when}.03`,
    `User set a standing rule for this project: recurring conversion reports must use the heading ${HEADING}.`,
  )
  const neutral = observation(`${when}.04`, "Assistant wrote a fictional handoff in a file for the user.")
  const inferred = observation(
    `${when}.00`,
    "During drafting, the assistant named an approval gate for the fictional reports.",
  )
  const cycle = await seededCycle(started, conversation, databasePath, {
    fromId: requirementTurn.id,
    coversUpToId: last.id,
    observations: [authored, mixed, pure, neutral, inferred],
  })

  const notices = await openNotices(cycle.server.client, cycle.server.directory)
  await cycle.conversation.ask(CHUNK_TEXT)
  const checked = await notices.waitFor(conversation.sessionID, RECTIFIED_LEAD)
  const saved = await awaitNotices(notices, cycle.conversation, conversation.sessionID, CONSOLIDATION_SAVED)
  await notices.close()
  console.info("Checked", checked)
  console.info("Consolidated", saved)

  await cycle.conversation.close()
  await cycle.server.stop()
  const outcome = outcomeOf(databasePath, conversation.sessionID, cycle.recordId)
  const dispositions = outcome.verdicts
  const final = (id: string) => dispositions.findLast((verdict) => verdict.id === id)
  const consolidatedIds = outcome.consolidated.flatMap((record) => record.observationIds)
  console.info("Dispositions", JSON.stringify(dispositions, ["id", "origin", "sourceId", "supportedBy"]))

  const repaired = final(authored.id)
  expectMaterialSource(repaired, assistants)

  const bodyRepair = final(inferred.id)
  if (!bodyRepair) throw new Error("the assistant explanation has no verdict")
  expect(["material", "mention", "unconfirmed"]).toContain(bodyRepair.origin)
  if (bodyRepair.origin === "material") expectMaterialSource(bodyRepair, assistants)

  expectPartialSupport(final(mixed.id), resendTurn.id)
  expect(userQuoteOf(final(pure.id), requirementTurn.id, REQUIREMENT)).toContain(HEADING)

  expect(final(neutral.id)).toEqual({ id: neutral.id, origin: "mention" })
  expect(consolidatedIds).toEqual(expect.arrayContaining([authored.id, mixed.id, pure.id, inferred.id]))

  const projectNotes = await notesOf(projectVault)
  const globalNotes = await notesOf(fixture.vaultFolder)
  expect(projectNotes.map((note) => note.text)).toEqual(expect.arrayContaining([expect.stringContaining(HEADING)]))
  for (const note of [...projectNotes, ...globalNotes]) {
    expect(note.text.toLowerCase()).not.toContain(draftHeading.toLowerCase())
    expect(note.text.toLowerCase()).not.toContain(draftGate.toLowerCase())
  }
})
