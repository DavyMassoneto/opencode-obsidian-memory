import type { OpenCode } from "@opencode/client";
import { z } from "zod";

const memoryStatus = z.strictObject({
  sessionID: z.string(), phase: z.enum(["idle", "observing", "consolidating", "error"]), message: z.string(), sequence: z.number().int(),
});

export async function promptAndProcess(client: ReturnType<typeof OpenCode.make>, sessionID: string, text: string, responses: string[] = []) {
  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(150000)]);
  const events = client.event.subscribe({ signal })[Symbol.asyncIterator]();
  const phases: string[] = [];
  try {
    const connected = await events.next();
    if (connected.done || connected.value.type !== "server.connected") throw new Error("Processing event stream did not connect");
    await client.session.prompt({ sessionID, text }, { signal });
    for (;;) {
      const next = await events.next();
      if (next.done) throw new Error("Processing stream closed before completion");
      if (next.value.type === "session.text.delta") responses.push(next.value.data.delta);
      if (next.value.type !== "rpc.opencode-obsidian-memory.status") continue;
      const payload: unknown = next.value.data;
      const status = memoryStatus.parse(payload);
      if (status.sessionID !== sessionID) continue;
      if (status.phase === "error") throw new Error(status.message);
      if (status.phase === "idle" && !phases.includes("observing")) continue;
      phases.push(status.phase);
      if (status.phase === "idle") break;
    }
    await client.experimental.session.wait({ sessionID }, { signal });
    return phases;
  } finally {
    controller.abort();
    await events.return?.();
  }
}
