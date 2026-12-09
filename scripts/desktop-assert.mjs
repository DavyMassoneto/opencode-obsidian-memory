import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { unzipSync } from "fflate";
import { OpenCode } from "@opencode/client";
import { Service } from "@opencode/client/service";

const archive = unzipSync(await readFile("/profile/exports/desktop.zip"));
assert.equal(Buffer.from(archive["global/desktop.md"]).toString(), "Desktop export preserves original source bytes.\r\n");
const endpoint = await Service.discover({ file: "/profile/state/opencode/service.json", version: "2.4.1" });
assert(endpoint);
const client = OpenCode.make({ baseUrl: endpoint.url, headers: Service.headers(endpoint) });
const sessions = await client.session.list({});
assert.equal(sessions.data.length, 1);
let assistantMessages = 0;
for (const session of sessions.data) {
  await client.session.command({ sessionID: session.id, name: "memory-import", text: "" }, { signal: AbortSignal.timeout(10000) });
  await client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(10000) });
  const messages = await client.message.list({ sessionID: session.id });
  assistantMessages += messages.data.filter((message) => message.type === "assistant").length;
  assert.equal((await client.session.form.list({ sessionID: session.id })).length, 0);
  assert.equal((await client.session.inbox.list({ sessionID: session.id })).length, 0);
}
assert.equal(assistantMessages, 0);
assert.equal((await client.server.info()).version, "2.4.1");
console.log("PASS: OpenCode Desktop 2.4.1 own dialogs exported exact CRLF bytes; 1 session, 0 assistant messages, 0 pending forms.");
