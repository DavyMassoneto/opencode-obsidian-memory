import { expect, test } from "vitest"

import {
  anthropicEfforts,
  anthropicRequestCount,
  createUiSession,
  e2eCredentials,
  flushSessionNotices,
  importableMemory,
  REASONING_MODEL,
  reasoningEfforts,
  runUiCommand,
  startModelProxy,
  startOpencodeServer,
  waitForPlugin,
  waitForTranscriptText,
  writeOmMemory,
} from "#test-helpers"

const PLUGIN_ID = "opencode-obsidian-memory"

const ANTHROPIC_MODEL = "cc/claude-haiku-5-5"

test("the reasoning level of the import reaches the provider request", async () => {
  const proxy = await startModelProxy(e2eCredentials().url)
  const server = await startOpencodeServer({ modelBaseUrl: proxy.baseUrl })
  await waitForPlugin(server.client, server.directory, PLUGIN_ID)
  await importableMemory(server, REASONING_MODEL)
  await writeOmMemory(server.directory)
  const sessionID = await createUiSession(server.client, server.directory)

  const importing = runUiCommand(server.client, sessionID, "memory-import")
  await importing

  await flushSessionNotices(server.client, sessionID)
  await waitForTranscriptText(server.client, sessionID, "Imported")
  const efforts = reasoningEfforts(proxy.requests)
  expect(efforts.length).toBeGreaterThan(0)
  expect(efforts).toContain("medium")
  await proxy.close()
})

test("the reasoning level reaches an Anthropic-format provider as its effort", async () => {
  const proxy = await startModelProxy(e2eCredentials().url)
  const server = await startOpencodeServer({ modelBaseUrl: proxy.baseUrl })
  await waitForPlugin(server.client, server.directory, PLUGIN_ID)
  await importableMemory(server, ANTHROPIC_MODEL)
  await writeOmMemory(server.directory)
  const sessionID = await createUiSession(server.client, server.directory)

  const importing = runUiCommand(server.client, sessionID, "memory-import")
  await importing

  await flushSessionNotices(server.client, sessionID)
  await waitForTranscriptText(server.client, sessionID, "Imported")
  const efforts = anthropicEfforts(proxy.requests)
  expect(anthropicRequestCount(proxy.requests)).toBeGreaterThan(0)
  expect(efforts.length).toBeGreaterThan(0)
  expect(efforts).toContain("medium")
  await proxy.close()
})
