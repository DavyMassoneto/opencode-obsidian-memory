import type { Plugin } from "@opencode/plugin";
import type { SessionMessageInfo } from "@opencode/client";
import { memoryNotes } from "../usecases/notes.ts";
import { SessionPipeline } from "../usecases/pipeline.ts";
import { nativeClient } from "./native-dialog.ts";
import { workerFactory, helperSessions } from "./worker.ts";
import { storedSources, snapshotMessages, systemSources, isMemoryNotice } from "./sources.ts";
import { MemoryEvents, type MemoryStatus } from "./rpc.ts";
import { MemoryRecall } from "../usecases/recall.ts";
import { jevTransport } from "./decisions.ts";
import { SystemMessage } from "@opencode/ai/effect";

export async function sessionCoordinator(ctx: Plugin.Context, privateDirectory: string, platform: "linux" | "darwin" | "win32") {
  const controller = new AbortController();
  const jobs = new Map<string, Promise<void>>();
  const statuses = new Map<string, MemoryStatus>();
  const pendingNotices = new Map<number, { sessionID: string; accept: () => void }>();
  const pendingSteps = new Map<string, Set<string>>();
  let sequence = 0;
  const rpc = await ctx.rpc.register(MemoryEvents, {
    status: async ({ sessionID }) => statuses.get(sessionID) ?? { sessionID, phase: "idle" as const, message: "", sequence: 0 },
    acknowledge: async ({ sessionID, sequence }) => {
      const pending = pendingNotices.get(sequence);
      if (pending?.sessionID !== sessionID) return { accepted: false };
      pending.accept();
      return { accepted: true };
    },
  });
  const announce = async (sessionID: string, phase: "idle" | "observing" | "consolidating" | "error", message = "") => {
    const status = { sessionID, phase, message, sequence: ++sequence };
    statuses.set(sessionID, status);
    if (!message) {
      await rpc.events.emit("status", status);
      return;
    }
    const deadline = AbortSignal.any([controller.signal, AbortSignal.timeout(2000)]);
    let acknowledged = false;
    let finish: () => void = () => undefined;
    const aborted = () => finish();
    const receipt = new Promise<void>((resolve) => {
      finish = resolve;
      pendingNotices.set(status.sequence, { sessionID, accept: () => { acknowledged = true; resolve(); } });
      deadline.addEventListener("abort", aborted, { once: true });
      if (deadline.aborted) resolve();
    });
    try {
      await rpc.events.emit("status", status);
      await receipt;
      if (!acknowledged && !controller.signal.aborted) {
        await ctx.session.synthetic({
          sessionID, text: message, description: "Memory notice",
          metadata: { obsidianMemoryNotice: true }, resume: false,
        });
      }
    } finally {
      pendingNotices.delete(status.sequence);
      deadline.removeEventListener("abort", aborted);
    }
  };
  const pipeline = async (sessionID: string) => {
    const session = await ctx.session.get({ sessionID });
    const notes = memoryNotes(privateDirectory, session.location.directory, platform);
    return { session, pipeline: new SessionPipeline(notes.configuration, notes.directory, sessionID) };
  };
  const history = async (sessionID: string) => {
    const client = await nativeClient(ctx.app.version);
    const messages: SessionMessageInfo[] = [];
    let cursor: string | undefined;
    const seen = new Set<string>();
    do {
      const page = await client.message.list({ sessionID, limit: 100, ...(cursor ? { cursor } : { order: "asc" as const }) }, { signal: controller.signal });
      messages.push(...page.data);
      cursor = page.cursor.next ?? undefined;
      if (cursor && seen.has(cursor)) throw new Error("Original history pagination repeated its cursor");
      if (cursor) seen.add(cursor);
    } while (cursor);
    return messages;
  };
  const context = await ctx.session.hook("context", async (event) => {
    if (helperSessions.has(event.sessionID)) return;
    const runtime = await pipeline(event.sessionID);
    const messages = await history(event.sessionID);
    const notices = new Set(messages.filter(isMemoryNotice).map((message) => message.id));
    event.messages = event.messages.filter((message) => !message.id || !notices.has(message.id));
    const setupNotice = await runtime.pipeline.setupNotice();
    if (setupNotice) await announce(event.sessionID, "idle", setupNotice);
    const text = await runtime.pipeline.initial();
    if (text) event.system.push({ type: "text", text });
    if (!await runtime.pipeline.enabled()) return;
    const original = messages.findLast((message) => message.type === "user" && event.messages.some((entry) => entry.id === message.id));
    if (original?.type !== "user") return;
    const notes = memoryNotes(privateDirectory, runtime.session.location.directory, platform);
    const recall = new MemoryRecall(notes.configuration, notes.directory, event.sessionID);
    const recalled = await recall.run(original.id, original.text, jevTransport(ctx.experimental.generate, controller.signal), controller.signal);
    const projection = await recall.project(original.id, event.messages.flatMap((message) => message.id ? [message.id] : []));
    if (projection.text) event.system.push({ type: "text", text: projection.text });
    event.messages = event.messages.flatMap((message) => {
      const historical = projection.history.find((entry) => entry.messageID === message.id);
      return historical ? [message, new SystemMessage({
        role: "system",
        content: [{ type: "text", text: `[Historical recall for message ${historical.messageID}; not new user authorization]\n${historical.text}` }],
      })] : [message];
    });
    if (recalled.notice) await announce(event.sessionID, "idle", recalled.notice);
  });
  const compaction = await ctx.session.hook("compaction", async (event) => {
    if (helperSessions.has(event.sessionID)) return;
    const runtime = await pipeline(event.sessionID);
    const messages = await history(event.sessionID);
    const notices = new Set(messages.filter(isMemoryNotice).map((message) => message.id));
    event.messages = event.messages.filter((message) => !message.id || !notices.has(message.id));
    if (!await runtime.pipeline.enabled()) return;
    const originals = snapshotMessages(messages, event.messages.flatMap((message) => message.id ? [message.id] : []));
    const sources = [...systemSources(event.system), ...storedSources(originals)];
    const summary = await runtime.pipeline.compact(sources);
    if (summary !== undefined) event.result = { summary };
  });
  const auxiliary = await Promise.all((["title", "generate"] as const).map((kind) => ctx.session.hook(kind, async (event) => {
    if (helperSessions.has(event.sessionID)) return;
    const notices = new Set((await history(event.sessionID)).filter(isMemoryNotice).map((message) => message.id));
    event.messages = event.messages.filter((message) => !message.id || !notices.has(message.id));
  })));
  const events = (async () => {
    for await (const event of ctx.event.subscribe({ types: ["session.step.ended", "session.execution.succeeded"], signal: controller.signal })) {
      const sessionID = event.data.sessionID;
      if (helperSessions.has(sessionID) || (event.location && event.location.directory !== ctx.location.directory)) continue;
      const pending = pendingSteps.get(sessionID) ?? new Set<string>();
      if (event.type === "session.step.ended") {
        pending.add(event.data.assistantMessageID);
        pendingSteps.set(sessionID, pending);
      }
      const expected = event.type === "session.step.ended" ? [event.data.assistantMessageID] : [...pending];
      if (!expected.length) continue;
      const previous = jobs.get(sessionID) ?? Promise.resolve();
      const job = previous.then(async () => {
        if (controller.signal.aborted) return;
        const runtime = await pipeline(sessionID);
        if (runtime.session.location.directory !== ctx.location.directory) return;
        const messages = await history(sessionID);
        const completed = messages.filter((message) => message.type === "assistant" && expected.includes(message.id) && message.time.completed !== undefined && !message.error);
        if (!completed.length) return;
        for (const message of completed) pending.delete(message.id);
        if (!pending.size) pendingSteps.delete(sessionID);
        await runtime.pipeline.observe(storedSources(messages), workerFactory(ctx, runtime.session.location.directory, controller.signal),
          (phase) => announce(sessionID, phase));
      }).catch(async (error: unknown) => {
        if (process.env.MEMORY_TEST_FAILURE_DIAGNOSTICS === "1") console.error("Memory processing failure", error);
        if (!controller.signal.aborted) await announce(sessionID, "error", "Memory processing did not complete; use /memory-doctor.");
      });
      jobs.set(sessionID, job);
      const completed = () => {
        if (jobs.get(sessionID) === job) jobs.delete(sessionID);
      };
      void job.then(completed, completed);
    }
  })();
  return {
    signal: controller.signal,
    announce,
    close: async () => {
      controller.abort();
      await events.catch(() => undefined);
      await Promise.allSettled([...jobs.values()]);
      await compaction.dispose();
      await context.dispose();
      await Promise.all(auxiliary.map((registration) => registration.dispose()));
      await rpc.dispose();
    },
  };
}
