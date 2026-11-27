import { expect, test } from "vitest"

import { openEvents, startOpencodeServer, waitForPlugin } from "#test-helpers"

const PLUGIN_ID = "opencode-obsidian-memory"

test("OpenCode loads the plugin package the configuration names", async () => {
  const server = await startOpencodeServer()
  const events = await openEvents(server.client, server.directory)
  const connected = await events.next()
  await events.close()
  expect(connected.type).toBe("server.connected")
  const plugin = await waitForPlugin(server.client, server.directory, PLUGIN_ID)
  expect(plugin.source.type).toBe("local")
  expect(plugin.source.path?.replaceAll("\\", "/")).toBe(server.packageDirectory.replaceAll("\\", "/"))
  expect(plugin.features.server).toBe(true)
  expect(plugin.state.status).toBe("active")
})
