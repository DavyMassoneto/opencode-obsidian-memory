import type { Plugin } from "@opencode/plugin";
import type { WorkerFactory } from "../usecases/workers.ts";

export function workerFactory(ctx: Plugin.Context, signal?: AbortSignal): WorkerFactory {
  return async (options) => {
    const catalog = await ctx.model.list();
    const model = catalog.data.find((entry) => (entry.type ?? "chat") === "chat" && entry.providerID === options.model.provider && entry.id === options.model.id);
    if (!model) throw new Error(`Configured memory model is unavailable: ${options.model.provider}/${options.model.id}`);
    const variant = model.variants.some((entry) => entry.id === options.thinking) ? options.thinking : undefined;
    let generating = false;
    let closed = false;
    return {
      generate: async (instructions, prompt) => {
        if (closed || generating) throw new Error("Memory worker is closed or already generating");
        generating = true;
        try {
          const response = (await ctx.experimental.generate.text({
            prompt: `${instructions}\n\n---\n\n${prompt}`,
            model: { providerID: options.model.provider, id: options.model.id, ...(variant ? { variant } : {}) },
          }, { signal })).text;
          if (process.env.MEMORY_TEST_FAILURE_DIAGNOSTICS === "1") console.error("Memory helper response", JSON.stringify({ task: options.task, response }));
          return response;
        } finally {
          generating = false;
        }
      },
      close: async () => {
        closed = true;
      },
    };
  };
}
