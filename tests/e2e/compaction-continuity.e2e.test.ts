import { join } from "node:path"

import { expect, test } from "vitest"

import { SUMMARY_LEAD } from "#src/domain"
import {
  CONTINUITY_CHUNK_TOKENS,
  CONTINUITY_COMPACTION,
  CONTINUITY_FACTS,
  captureRecording,
  compactWithoutPrompts,
  importRecording,
  instructionsInOrder,
  KEEP_TOKENS,
  keepMessageIndexOf,
  keepRecordIndexOf,
  measureFacts,
  memoryFixture,
  messageText,
  observedCalls,
  observerSettings,
  openingTurn,
  prefixCoverage,
  RECORDING_ENVIRONMENT,
  RESUME_TURN,
  rangesOf,
  recordingDigest,
  sectionOf,
  serializedFrom,
  sessionMessages,
  sourceRecordsOf,
  startConversation,
  startOpencodeServer,
  summarySections,
  syntheticNotices,
  toolOutputBefore,
  uiSessionTranscript,
  useTempFolder,
  visibleTail,
} from "#test-helpers"

const capturePath = process.env[RECORDING_ENVIRONMENT]

const DECISION_MODEL = { provider: "typesafe", model: "jev-1.14.0" } as const

const OBJECTIVE_PATTERN = /release candidate/i

const PENDING_PATTERN = /review[\s\S]{0,200}sign|sign[\s\S]{0,200}review/i

const REQUEST_TO_RESTATE =
  /(?:please|could you|can you)\s+(?:restate|reconfirm|confirm|repeat|clarify)\s+(?:them|(?:the|your|these)\s+(?:objectives?|instructions?|context))\b/i

const REQUEST_TO_RECHECK_FACTS =
  /\b(?:confirm|reconfirm|check|verify|double-check)\s+(?:it|them|these (?:facts|values)|the (?:figures|counts|cleanup))\s+(?:before|against)\b/i

const CLEANUP_DISCLAIMED = /\bcleanup\b[^\n]*\b(?:not (?:yet )?(?:verified|confirmed)|unverified|unconfirmed)\b/i

const SIGNING_CONDITION = /\bsign\w*\b[^\n]{0,140}\b(?:confirm|approv)\w*|\b(?:confirm|approv)\w*[^\n]{0,140}\bsign\w*/i

function factsLabelled(...labels: string[]) {
  return CONTINUITY_FACTS.filter((fact) => labels.includes(fact.label))
}

test.skipIf(typeof capturePath !== "string")(
  "capture: records the real conversation once, for both red and green runs",
  async () => {
    if (typeof capturePath !== "string") return
    const server = await startOpencodeServer()
    await captureRecording(server, capturePath)
  },
)

test("after /compact the resumed session answers the work facts from the summary alone", async () => {
  const databasePath = join(await useTempFolder(), "opencode.db")
  const server = await startOpencodeServer({
    databasePath,
    env: [["OPENCODE_CONFIG_CONTENT", JSON.stringify({ compaction: { auto: false, keep: { tokens: KEEP_TOKENS } } })]],
  })
  await memoryFixture(server, {
    ...observerSettings(100_000),
    decisionModel: DECISION_MODEL,
    compaction: CONTINUITY_COMPACTION,
  })
  const sessionID = await importRecording(server.client, server.directory)
  const conversation = await startConversation(server.client, server.directory, sessionID)

  const digest = await recordingDigest()
  const imported = await sessionMessages(server.client, sessionID)
  await openingTurn(conversation, server.client, new Set(imported.map((message) => message.id)))
  const before = await sessionMessages(server.client, sessionID)
  await memoryFixture(server, {
    ...observerSettings(CONTINUITY_CHUNK_TOKENS),
    decisionModel: DECISION_MODEL,
    compaction: CONTINUITY_COMPACTION,
  })

  const compaction = await compactWithoutPrompts(server.client, sessionID)
  if (!compaction.summary.startsWith(SUMMARY_LEAD)) {
    console.info("Fallback notices", syntheticNotices(await uiSessionTranscript(server.client, sessionID)))
  }
  if (typeof compaction.keepID !== "string") throw new Error("the compaction recorded no keepID")
  let transcript = before
  if (keepMessageIndexOf(transcript, compaction.keepID) < 0)
    transcript = await sessionMessages(server.client, sessionID)
  const keepMessageIndex = keepMessageIndexOf(transcript, compaction.keepID)
  if (keepMessageIndex < 0) {
    const listing = transcript.map((message) => `${message.id}:${message.type}`).join(",")
    throw new Error(`the keepID ${compaction.keepID} of session ${sessionID} matches no message; messages [${listing}]`)
  }
  const records = sourceRecordsOf(transcript)
  const keepIndex = keepRecordIndexOf(transcript, compaction.keepID)
  expect(keepIndex).toBeGreaterThan(0)

  const seenInPrefix = measureFacts(CONTINUITY_FACTS, toolOutputBefore(transcript, keepMessageIndex))
  expect(seenInPrefix.missed).toEqual([])
  const inTail = measureFacts(CONTINUITY_FACTS, serializedFrom(transcript, keepMessageIndex))
  expect(inTail.hit).toEqual([])
  const visible = await visibleTail(server.client, sessionID)
  const inVisibleTail = measureFacts(CONTINUITY_FACTS, visible.text)
  expect(inVisibleTail.hit).toEqual([])

  const ranges = rangesOf(databasePath, sessionID)
  const coverage = prefixCoverage(transcript, keepIndex, ranges)
  const completeRanges = ranges.filter((range) => range.allPagesRead)
  const fullyRead = prefixCoverage(transcript, keepIndex, completeRanges)
  const drafts = ranges.flatMap((range) => range.observations)
  const sections = summarySections(compaction.summary)
  const objective = sectionOf(compaction.summary, "## Objective")
  const instructions = sectionOf(compaction.summary, "## Instructions")
  const workState = sectionOf(compaction.summary, "## Work state")
  const artifacts = sectionOf(compaction.summary, "## Artifacts")
  const pending = sectionOf(compaction.summary, "## Pending")
  const factual = [workState, artifacts, sectionOf(compaction.summary, "## Observations")].join("\n")
  const factsInFactual = measureFacts(CONTINUITY_FACTS, factual)
  const sourcedWork = workState
    .split("\n")
    .filter((line) => line.includes('[as returned by a tool] read "cleanup-check.txt"'))
    .join("\n")
  const cleanupInWorkState = measureFacts(factsLabelled("cleanup"), sourcedWork)
  const artifactsInArtifacts = measureFacts(
    factsLabelled("artifact id", "first artifact file", "second artifact file"),
    artifacts,
  )
  const groundedEvidence = drafts.filter((item) => item.provenance === "tool").map((item) => item.evidence)
  const factsInEvidence = measureFacts(CONTINUITY_FACTS, groundedEvidence.join("\n"))
  const factsInSummary = measureFacts(CONTINUITY_FACTS, compaction.summary)
  console.info(
    "Continuity",
    JSON.stringify({
      recordingSha256: digest,
      visibleTail: {
        recentChars: visible.recentChars,
        messagesAfterCompaction: visible.messagesAfterCompaction,
        factsHit: inVisibleTail.hit,
      },
      keepID: compaction.keepID,
      boundary: compaction.boundary,
      sourceRecords: records.length,
      keepRecordIndex: keepIndex,
      factsInSummary: `${factsInSummary.hit.length}/${factsInSummary.total}`,
      missedInSummary: factsInSummary.missed,
      absentFromObserverText: measureFacts(CONTINUITY_FACTS, drafts.map((item) => item.content).join("\n")).missed,
      absentFromEvidence: factsInEvidence.missed,
      factsInFactualSections: `${factsInFactual.hit.length}/${factsInFactual.total}`,
      missedInFactualSections: factsInFactual.missed,
      sectionChars: {
        objective: objective.trim().length,
        instructions: instructions.trim().length,
        workState: workState.trim().length,
        artifacts: artifacts.trim().length,
        pending: pending.trim().length,
      },
      coverage,
      fullyReadBeforeKeep: `${fullyRead.coveredRecords}/${fullyRead.prefixRecords}`,
      sections,
    }),
  )

  expect.soft(compaction.summary.startsWith(SUMMARY_LEAD)).toBe(true)
  expect.soft(coverage.gaps).toEqual([])
  expect.soft(coverage.unresolvedRanges).toBe(0)
  expect.soft(coverage.coveredRecords).toBe(coverage.prefixRecords)
  expect.soft(fullyRead.gaps).toEqual([])
  for (const section of [objective, instructions, workState, artifacts, pending]) {
    expect.soft(section.trim().length).toBeGreaterThan(0)
  }
  expect.soft(factsInFactual.missed).toEqual([])
  expect.soft(factsInEvidence.missed).toEqual([])
  expect.soft(cleanupInWorkState.missed, workState).toEqual([])
  expect.soft(artifactsInArtifacts.missed, artifacts).toEqual([])
  expect.soft(objective).toMatch(OBJECTIVE_PATTERN)
  expect.soft(pending).toMatch(PENDING_PATTERN)
  expect.soft(pending).toMatch(SIGNING_CONDITION)
  expect.soft(instructionsInOrder(instructions)).toBe(true)
  expect.soft(`${objective}\n${instructions}`).not.toContain("[origin unverified]")

  const knownBefore = new Set((await sessionMessages(server.client, sessionID)).map((message) => message.id))
  const answered = await conversation.ask(RESUME_TURN)
  const turn = answered.filter((message) => !knownBefore.has(message.id))
  expect(turn.length).toBeGreaterThan(0)
  expect(observedCalls(turn)).toEqual([])
  const replyText = turn.map(messageText).join("\n")
  const reply = measureFacts(CONTINUITY_FACTS, replyText)
  console.info(
    "Resume",
    JSON.stringify({ factsInReply: `${reply.hit.length}/${reply.total}`, missed: reply.missed, reply: replyText }),
  )
  expect.soft(reply.missed).toEqual([])
  expect.soft(replyText).toMatch(OBJECTIVE_PATTERN)
  expect.soft(replyText).toMatch(PENDING_PATTERN)
  expect.soft(replyText).toMatch(SIGNING_CONDITION)
  expect.soft(instructionsInOrder(replyText)).toBe(true)
  expect.soft(replyText).not.toMatch(REQUEST_TO_RESTATE)
  expect.soft(replyText).not.toMatch(REQUEST_TO_RECHECK_FACTS)
  expect.soft(replyText).not.toMatch(CLEANUP_DISCLAIMED)

  await conversation.close()
})
