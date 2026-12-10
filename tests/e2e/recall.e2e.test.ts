import { join } from "node:path";
import { expect, it } from "vitest";
import { startHost } from "#test-helpers";
import { MemoryNotes } from "../../src/usecases/notes.ts";
import { SessionLedger } from "../../src/services/sessions.ts";

it("uses the configured real Jev classifier and actual semantic embeddings to recall a previously stored project preference", async () => {
  const host = await startHost();
  try {
    const saved = await new MemoryNotes(host.configuration, host.project).add({
      vault: "global", folder: "Preferences", statement: "Deployment rollback", type: "rule",
      body: "Every deployment must include an auditable rollback command before production publication.",
    });
    const session = await host.client.session.create({
      title: "Actual Jev recall acceptance", location: { directory: host.project },
      model: { providerID: "omniroute", id: "cc/claude-haiku-5-5" },
    });
    await host.client.session.prompt({ sessionID: session.id, text: "What deployment rollback requirement did I ask you to remember? Answer from the supplied stored memory, without using any tools." });
    await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(150000) });
    const ledger = new SessionLedger(join(host.configuration.directory, "sessions.sqlite"));
    try {
      const state = ledger.read(session.id).state;
      expect(state.recalls[0]?.notice).toBeUndefined();
      expect(state.recalls[0]?.text).toContain(saved.note.body);
      expect(state.loaded).toContain(`global:${saved.note.metadata.id}`);
    } finally {
      ledger.close();
    }
    const messages = await host.client.message.list({ sessionID: session.id });
    expect(messages.data.some((message) => message.type === "assistant" && message.content.some((part) => part.type === "text" && /rollback/iu.test(part.text)))).toBe(true);
  } catch (error) {
    await host.preserveFailure("", []);
    throw error;
  } finally {
    await host.stop();
  }
});
