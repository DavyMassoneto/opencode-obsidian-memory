import { expect, test } from "vitest"

import { NO_MEMORY_NOTICE, OBSERVER_FAILED, OBSERVER_STARTED } from "#src/opencode"
import {
  sendRequest,
  startConversation,
  startOpencodeServer,
  syntheticNotices,
  uiSessionTranscript,
} from "#test-helpers"

const FLUSH = "Reply with only ACK and do not call any tool."

test("a session with no memory config gets one setup notice and no observation at all", async () => {
  const server = await startOpencodeServer()
  const conversation = await startConversation(server.client, server.directory)

  await conversation.ask("Say only hello. Do not call any tool.")
  await conversation.ask(FLUSH)
  await conversation.ask(FLUSH)

  const notices = syntheticNotices(await uiSessionTranscript(server.client, conversation.sessionID))
  expect(notices.filter((notice) => notice === NO_MEMORY_NOTICE)).toHaveLength(1)
  expect(notices.filter((notice) => notice.startsWith(OBSERVER_STARTED))).toHaveLength(0)
  expect(notices.filter((notice) => notice.startsWith(OBSERVER_FAILED))).toHaveLength(0)

  const forms = await sendRequest(server.client, "GET", `/api/session/${conversation.sessionID}/form`, undefined)
  expect(JSON.parse(forms).data).toHaveLength(0)

  await conversation.close()
})
