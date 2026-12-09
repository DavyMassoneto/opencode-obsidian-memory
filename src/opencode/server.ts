import { homedir } from "node:os";
import { join } from "node:path";
import { Plugin } from "@opencode/plugin";
import { z } from "zod";
import { memoryNotes, noteType } from "../usecases/notes.ts";
import { MemoryDialogs } from "../usecases/dialogs.ts";
import { nativeClient, nativeQuestion } from "./native-dialog.ts";
import { MemoryDoctor } from "../usecases/doctor.ts";
import { MemoryImport } from "../usecases/import.ts";
import { workerFactory } from "./worker.ts";
import { sessionCoordinator } from "./coordinator.ts";
import { SemanticSearch } from "../usecases/semantic.ts";

const scope = z.enum(["global", "project"]);
const locate = { vault: scope, path: z.string() };
const content = {
  folder: z.string(),
  statement: z.string(),
  type: noteType,
  body: z.string(),
  dontForget: z.boolean().optional(),
};

export default Plugin.define({
  id: "opencode-obsidian-memory",
  async setup(ctx) {
    const privateDirectory = join(
      process.env.OPENCODE_CONFIG_DIR ??
        join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "opencode"),
      "opencode-obsidian-memory",
    );
    const platform = process.platform === "win32" ? "win32" : process.platform === "darwin" ? "darwin" : "linux";
    const memory = async (sessionID: string) => {
      const session = await ctx.session.get({ sessionID });
      return memoryNotes(privateDirectory, session.location.directory, platform);
    };
    const coordinator = await sessionCoordinator(ctx, privateDirectory, platform);
    const registration = await ctx.tool.transform((editor) => {
      editor.add({
        name: "memory_search",
        description: "Search durable memory notes by semantic similarity. Select global, project or both vaults.",
        input: z.strictObject({ query: z.string(), vault: z.enum(["global", "project", "both"]) }),
        execute: async (input, context) => {
          const notes = await memory(context.sessionID);
          return { content: JSON.stringify(await new SemanticSearch(notes.configuration, notes.directory).search(input.query, input.vault)) };
        },
      });
      editor.add({
        name: "memory_get",
        description: "Read a complete durable memory note by vault and Markdown path, including archive paths.",
        input: z.strictObject(locate),
        execute: async (input, context) => ({
          content: JSON.stringify(await (await memory(context.sessionID)).get(input.vault, input.path)),
        }),
      });
      editor.add({
        name: "memory_add",
        description: "Save one English memory point only when the user explicitly asks to remember it. The statement is its filename; the body preserves its details.",
        input: z.strictObject({ vault: scope, ...content }),
        execute: async (input, context) => ({
          content: JSON.stringify(await (await memory(context.sessionID)).add(input)),
        }),
      });
      editor.add({
        name: "memory_update",
        description: "Change a note only when the user explicitly asks to change that memory. Preserve the identity and all instructions not changed by the user.",
        input: z.strictObject({
          ...locate, body: z.string().optional(), type: noteType.optional(), dontForget: z.boolean().optional(),
        }),
        execute: async (input, context) => ({
          content: JSON.stringify(await (await memory(context.sessionID)).update(input.vault, input.path, input)),
        }),
      });
      editor.add({
        name: "memory_archive",
        description: "Retire a memory only when the user explicitly asks. Preserve its original content in archive/.",
        input: z.strictObject(locate),
        execute: async (input, context) => ({
          content: JSON.stringify(await (await memory(context.sessionID)).archive(input.vault, input.path)),
        }),
      });
      editor.add({
        name: "memory_succeed",
        description: "Replace a memory only when the user explicitly asks. Save a new point and archive the old one with reciprocal links.",
        input: z.strictObject({ ...locate, ...content }),
        execute: async (input, context) => ({
          content: JSON.stringify(await (await memory(context.sessionID)).succeed(input.vault, input.path, input)),
        }),
      });
    });
    const commands = await ctx.command.transform((editor) => {
      editor.add({
        name: "memory-import",
        description: "Import historical .memory records using the configured consolidator model, without changing source files.",
        execute: async ({ sessionID }) => {
          const notes = await memory(sessionID);
          const count = await new MemoryImport(notes.configuration, notes.directory).run(workerFactory(ctx, notes.directory, coordinator.signal));
          await coordinator.announce(sessionID, "idle", `Imported ${count} memory notes.`);
        },
      });
      editor.add({
        name: "memory-setup",
        description: "Configure global memory or edit its settings.",
        execute: async ({ sessionID }) => {
          const notes = await memory(sessionID);
          const dialogs = new MemoryDialogs(notes.configuration, notes.directory, (question) => nativeQuestion(ctx.app.version, sessionID, question));
          const models = await ctx.model.list();
          const session = await ctx.session.get({ sessionID });
          const current = session.model ?? (await ctx.model.default()).data;
          await dialogs.setup(models.data.filter((model) => (model.type ?? "chat") === "chat").map((model) => ({
            provider: model.providerID, id: model.id, name: model.name,
            price: model.cost.length ? Math.min(...model.cost.map((tier) => tier.input + tier.output)) : undefined,
          })), current ? { provider: current.providerID, id: current.id } : undefined);
        },
      });
      editor.add({
        name: "memory-init",
        description: "Register this working folder's project vault without moving an existing vault.",
        execute: async ({ sessionID }) => {
          const notes = await memory(sessionID);
          await new MemoryDialogs(notes.configuration, notes.directory, (question) => nativeQuestion(ctx.app.version, sessionID, question)).initializeProject();
        },
      });
      editor.add({
        name: "memory-doctor",
        description: "Inspect memory configuration, vault files, model availability and OpenCode compaction settings; offer only to complete blank notes.",
        execute: async ({ sessionID }) => {
          const notes = await memory(sessionID);
          const client = await nativeClient(ctx.app.version);
          const entries = await client.config.get({ location: { directory: notes.directory } });
          const compaction = { keepTokens: 15000, auto: true, source: "default" };
          for (const entry of entries) {
            if (entry.type !== "document") continue;
            if (entry.info.compaction?.keep?.tokens !== undefined) {
              compaction.keepTokens = entry.info.compaction.keep.tokens;
              compaction.source = entry.path ?? "inline config";
            }
            if (entry.info.compaction?.auto !== undefined) compaction.auto = entry.info.compaction.auto;
          }
          const catalog = await ctx.model.list({ types: ["chat", "decision"] });
          const plugins = await ctx.plugin.list();
          await new MemoryDoctor(notes.configuration, notes.directory, (question) => nativeQuestion(ctx.app.version, sessionID, question)).run(
            catalog.data.filter((entry) => (entry.type ?? "chat") === "chat" || entry.type === "decision").map((entry) => ({
              provider: entry.providerID, id: entry.id, kind: entry.type === "decision" ? "decision" : "chat",
            })),
            compaction, plugins.data.flatMap((entry) => entry.id ? [entry.id] : []),
          );
        },
      });
      editor.add({
        name: "memory-export",
        description: "Export the global and current project vaults as one zip without overwriting an existing export.",
        execute: async ({ sessionID }) => {
          const notes = await memory(sessionID);
          await new MemoryDialogs(notes.configuration, notes.directory, (question) => nativeQuestion(ctx.app.version, sessionID, question)).export();
        },
      });
    });
    const guard = await ctx.tool.hook("execute.before", async (event) => {
      await (await memory(event.sessionID)).guard(event.tool, event.input);
    });
    return async () => {
      await coordinator.close();
      await guard.dispose();
      await commands.dispose();
      await registration.dispose();
    };
  },
});
