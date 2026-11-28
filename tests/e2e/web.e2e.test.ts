import { chromium } from "playwright"
import { expect, test } from "vitest"

import {
  createUiSession,
  delay,
  flushSessionNotices,
  runUiCommand,
  sendRequest,
  startOpencodeServer,
  syntheticNotices,
  uiSessionTranscript,
  waitForPlugin,
  waitForTranscriptText,
} from "#test-helpers"

const PLUGIN_ID = "opencode-obsidian-memory"
const NOTICE_TEXT = "memory is not configured"
const COMMAND_SETTLE_MS = 30_000

test("a notice with no UI part shows text and never a question form in the web app", async () => {
  const server = await startOpencodeServer()
  await waitForPlugin(server.client, server.directory, PLUGIN_ID)
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ locale: "en-US" })
    await page.goto(server.client.baseUrl, { waitUntil: "networkidle", timeout: 30_000 })
    const pairing = await sendRequest(server.client, "POST", "/api/pair", JSON.stringify({}))
    await page
      .locator('input[type="text"]')
      .first()
      .fill(`${server.client.baseUrl}/auth/connect/${pairingValueOf(pairing)}`)
    await page
      .getByRole("button", { name: /connect/i })
      .first()
      .click()
    await page.getByText("Create a session to get started").waitFor({ timeout: 30_000 })

    const sessionID = await createUiSession(server.client, server.directory)
    await page.getByText("New session").first().waitFor({ timeout: 30_000 })
    await page.getByText("New session").first().click()
    await page.getByText("Ask anything", { exact: false }).first().waitFor({ timeout: 30_000 })

    const command = runUiCommand(server.client, sessionID, "memory-init")
    const settled = await Promise.race([command.then(() => "answered"), delay(COMMAND_SETTLE_MS).then(() => "pending")])
    expect(settled).toBe("answered")

    const forms = await sendRequest(server.client, "GET", `/api/session/${sessionID}/form`, undefined)
    expect(JSON.parse(forms).data).toHaveLength(0)
    expect(forms).not.toContain("Memory notice")
    expect(await page.getByText("OK", { exact: true }).count()).toBe(0)

    const transcript = await uiSessionTranscript(server.client, sessionID)
    expect(transcript).not.toContain('"type":"assistant"')

    await flushSessionNotices(server.client, sessionID)
    const delivered = await waitForTranscriptText(server.client, sessionID, NOTICE_TEXT)
    expect(syntheticNotices(delivered).filter((text) => text.includes(NOTICE_TEXT))).toHaveLength(1)
    expect(await page.getByText("OK", { exact: true }).count()).toBe(0)
    const afterTurn = await sendRequest(server.client, "GET", `/api/session/${sessionID}/form`, undefined)
    expect(JSON.parse(afterTurn).data).toHaveLength(0)
  } finally {
    await browser.close()
  }
})

function pairingValueOf(text: string): string {
  const parsed = JSON.parse(text)
  const code = parsed.code
  if (typeof code === "string") return code
  throw new Error(`the pairing answer is unreadable: ${text}`)
}

function ignoreDismissal(): void {}

function formIDOf(text: string): string {
  const parsed = JSON.parse(text)
  const [form] = parsed.data
  const id = form.id
  if (typeof id === "string") return id
  throw new Error(`the form list is unreadable: ${text}`)
}

test("a notice followed by a command question leaves the question form usable in the web app", async () => {
  const server = await startOpencodeServer()
  await waitForPlugin(server.client, server.directory, PLUGIN_ID)
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ locale: "en-US" })
    await page.goto(server.client.baseUrl, { waitUntil: "networkidle", timeout: 30_000 })
    const pairing = await sendRequest(server.client, "POST", "/api/pair", JSON.stringify({}))
    await page
      .locator('input[type="text"]')
      .first()
      .fill(`${server.client.baseUrl}/auth/connect/${pairingValueOf(pairing)}`)
    await page
      .getByRole("button", { name: /connect/i })
      .first()
      .click()
    await page.getByText("Create a session to get started").waitFor({ timeout: 30_000 })
    const sessionID = await createUiSession(server.client, server.directory)
    await page.getByText("New session").first().waitFor({ timeout: 30_000 })
    await page.getByText("New session").first().click()
    await page.getByText("Ask anything", { exact: false }).first().waitFor({ timeout: 30_000 })

    const command = runUiCommand(server.client, sessionID, "memory-init")
    const setup = runUiCommand(server.client, sessionID, "memory-setup")
    const question = page.getByText("Chat model for the observer", { exact: false }).first()
    await question.waitFor({ timeout: 30_000 })
    expect(await question.isVisible()).toBe(true)

    const forms = await sendRequest(server.client, "GET", `/api/session/${sessionID}/form`, undefined)
    expect(forms).toContain("Chat model for the observer")
    expect(forms).not.toContain("Memory notice")

    await sendRequest(server.client, "DELETE", `/api/session/${sessionID}/form/${formIDOf(forms)}`, undefined)
    await Promise.all([command.catch(ignoreDismissal), setup.catch(ignoreDismissal)])
  } finally {
    await browser.close()
  }
})
