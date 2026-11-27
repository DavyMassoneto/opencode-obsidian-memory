import { chromium } from "playwright"
import { expect, test } from "vitest"

import {
  createUiSession,
  delay,
  runUiCommand,
  sendRequest,
  startOpencodeServer,
  uiSessionTranscript,
  waitForPlugin,
} from "#test-helpers"

const PLUGIN_ID = "opencode-obsidian-memory"
const NOTICE_TEXT = "memory is not configured"
const COMMAND_SETTLE_MS = 30_000

test("a notice with no UI part shows an OK form live in the web app, without a model turn", async () => {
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
    const form = page.getByText(NOTICE_TEXT, { exact: false }).first()
    await form.waitFor({ timeout: 30_000 })
    expect(await form.isVisible()).toBe(true)
    await page.getByText("OK", { exact: true }).first().waitFor({ timeout: 30_000 })

    const forms = await sendRequest(server.client, "GET", `/api/session/${sessionID}/form`, undefined)
    expect(forms).toContain("Memory notice")
    expect(forms).toContain(NOTICE_TEXT)
    expect(forms).toContain('"options":[{"value":"OK","label":"OK"}]')

    const inbox = await sendRequest(server.client, "GET", `/api/session/${sessionID}/inbox`, undefined)
    expect(inbox).toContain(NOTICE_TEXT)
    const transcript = await uiSessionTranscript(server.client, sessionID)
    expect(transcript).not.toContain('"type":"assistant"')

    const settled = await Promise.race([command.then(() => "answered"), delay(COMMAND_SETTLE_MS).then(() => "pending")])
    expect(settled).toBe("answered")

    const formID = formIDOf(forms)
    await sendRequest(server.client, "DELETE", `/api/session/${sessionID}/form/${formID}`, undefined)
    await form.waitFor({ state: "hidden", timeout: 30_000 })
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
