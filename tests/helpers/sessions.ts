import { join } from "node:path";
import { SessionLedger, conversationPages } from "../../src/services/sessions.ts";
import { SessionMemory } from "../../src/usecases/session-memory.ts";
import { memoryFixture } from "./disk.ts";

export async function recordedContractFixture() {
  const fixture = await memoryFixture();
  const ledger = new SessionLedger(join(fixture.configuration.directory, "sessions.sqlite"));
  const sessionID = "contract-session";
  const memory = new SessionMemory(ledger, sessionID);
  const source = { id: "original", role: "user" as const, origin: "original" as const, text: "Run the checks and preserve the entire command." };
  memory.capture([source]);
  const [page] = conversationPages([source], 100);
  if (!page) throw new Error("Expected the complete source page");
  memory.recordPage(page, JSON.stringify({ observations: [{
    kind: "instruction", text: "Run the checks.", citations: [{ messageID: source.id, quote: "Run the checks" }],
  }] }));
  return { ...fixture, ledger, sessionID, memory, observationID: ledger.read(sessionID).state.observations[0]?.id ?? "" };
}
