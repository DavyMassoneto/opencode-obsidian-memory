import { OpenCode } from "@opencode/client";
import { Service } from "@opencode/client/service";
import { z } from "zod";
import type { Question } from "../usecases/dialogs.ts";

export async function nativeClient(version: string) {
  const endpoint = await Service.discover({ version });
  if (!endpoint) throw new Error("The running OpenCode service has no discoverable form endpoint");
  const client = OpenCode.make({ baseUrl: endpoint.url, headers: Service.headers(endpoint) });
  const server = await client.server.info();
  if (server.pid !== process.pid) throw new Error("Form endpoint belongs to a different OpenCode server");
  return client;
}

export async function nativeQuestion(version: string, sessionID: string, question: Question): Promise<string | undefined> {
  const client = await nativeClient(version);
  const cancellation = new AbortController();
  const signal = cancellation.signal;
  const iterator = client.event.subscribe({ types: ["form.replied", "form.cancelled"], signal })[Symbol.asyncIterator]();
  let formID: string | undefined;
  let settled = false;
  try {
    const connected = await iterator.next();
    if (connected.done || connected.value.type !== "server.connected") throw new Error("Native form event stream did not connect");
    const form = await client.session.form.create({
      sessionID, title: question.title, metadata: { owner: "opencode-obsidian-memory" },
      fields: [{
        key: "value", type: "string", title: question.title, description: question.description,
        required: true, default: question.default,
        options: question.options, custom: question.custom,
      }],
    }, { signal });
    formID = form.id;
    for (;;) {
      const next = await iterator.next();
      if (next.done) throw new Error("Native form stream ended before the answer");
      const event = next.value;
      if (
        (event.type !== "form.replied" && event.type !== "form.cancelled") ||
        event.data.sessionID !== sessionID || event.data.id !== formID
      ) continue;
      settled = true;
      if (event.type === "form.cancelled") return undefined;
      return z.strictObject({ value: z.string() }).parse(event.data.answer).value;
    }
  } finally {
    cancellation.abort();
    if (formID && !settled) {
      await client.session.form.cancel({ sessionID, formID, message: "Memory command stopped before receiving an answer" }, { signal: AbortSignal.timeout(5000) });
    }
    await iterator.return?.();
  }
}
