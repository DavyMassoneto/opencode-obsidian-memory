import { Plugin } from "@opencode/plugin";
import { InferenceSafety } from "./rpc.ts";
import { z } from "zod";

export default Plugin.define({
  id: "memory-test-no-inference-policy",
  async setup(ctx) {
    const rejected = { context: 0, generation: 0, request: 0, noticeMessages: 0, currentRecallChars: 0, historicalRecalls: [] as string[], contextTexts: [] as string[] };
    const rpc = await ctx.rpc.register(InferenceSafety, { stats: async () => ({ ...rejected }) });
    const requests = await ctx.session.hook("model.request", () => {
      rejected.request += 1;
      throw new Error("Inference is prohibited in this isolated host profile");
    });
    const context = await ctx.session.hook("context", (event) => {
      rejected.context += 1;
      rejected.contextTexts = [...event.system.map((part) => part.text), ...event.messages.flatMap((message) => message.content.flatMap((part) => part.type === "text" ? [part.text] : []))];
      rejected.currentRecallChars = event.system.filter((part) => part.text.startsWith("[Stored memory;")).reduce((count, part) => count + part.text.length, 0);
      rejected.historicalRecalls = event.messages.flatMap((message) => message.role === "system"
        ? message.content.flatMap((part) => part.type === "text" && part.text.startsWith("[Historical recall") ? [part.text] : [])
        : []);
      rejected.noticeMessages += event.messages.filter((message) =>
        z.object({ obsidianMemoryNotice: z.literal(true) }).safeParse(message.metadata).success).length;
      throw new Error("Inference is prohibited in this isolated host profile");
    });
    const generation = await ctx.session.hook("generate", () => {
      rejected.generation += 1;
      throw new Error("Inference is prohibited in this isolated host profile");
    });
    return async () => {
      await requests.dispose();
      await context.dispose();
      await generation.dispose();
      await rpc.dispose();
    };
  },
});
