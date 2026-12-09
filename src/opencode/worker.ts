import { SystemMessage } from "@opencode/ai/effect";
import type { Plugin } from "@opencode/plugin";
import type { WorkerFactory } from "../usecases/workers.ts";

export const helperSessions = new Set<string>();

export function workerFactory(ctx: Plugin.Context, directory: string, signal?: AbortSignal): WorkerFactory {
  return async (options) => {
    const catalog = await ctx.model.list();
    if (!catalog.data.some((model) => (model.type ?? "chat") === "chat" && model.providerID === options.model.provider && model.id === options.model.id)) {
      throw new Error(`Configured memory model is unavailable: ${options.model.provider}/${options.model.id}`);
    }
    const session = await ctx.session.create({
      title: `obsidian-memory: ${options.task}`,
      location: { directory },
      model: { providerID: options.model.provider, id: options.model.id },
    });
    helperSessions.add(session.id);
    let system = "";
    let generating = false;
    let closed = false;
    try {
      const hook = await ctx.session.hook("generate", (event) => {
        if (event.sessionID !== session.id) return;
        event.system = [{ type: "text", text: system }];
        event.messages.unshift(new SystemMessage({
          role: "system",
          content: [{ type: "effort", effort: options.thinking === "off" ? "none" : options.thinking }],
        }));
        event.tools = {};
      });
      return {
        generate: async (instructions, prompt) => {
          if (closed || generating) throw new Error("Memory helper session is closed or already generating");
          system = instructions;
          generating = true;
          try {
            const response = (await ctx.session.generate({ sessionID: session.id, prompt }, { signal })).text;
            if (process.env.MEMORY_TEST_FAILURE_DIAGNOSTICS === "1") console.error("Memory helper response", JSON.stringify({ task: options.task, response }));
            return response;
          } finally {
            generating = false;
          }
        },
        close: async () => {
          if (closed) return;
          closed = true;
          try {
            await hook.dispose();
          } finally {
            try {
              await ctx.session.remove({ sessionID: session.id });
            } finally {
              helperSessions.delete(session.id);
            }
          }
        },
      };
    } catch (error) {
      try {
        await ctx.session.remove({ sessionID: session.id });
      } finally {
        helperSessions.delete(session.id);
      }
      throw error;
    }
  };
}
