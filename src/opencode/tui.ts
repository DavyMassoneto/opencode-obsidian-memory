import { Plugin } from "@opencode/plugin/tui";
import { createEffect } from "solid-js";
import { clientQuestion } from "./client-question.ts";
import { MemoryEvents } from "./rpc.ts";

export default Plugin.define({
  id: "opencode-obsidian-memory.tui",
  setup(ctx) {
    const handled = new Set<string>();
    let currentDialog: string | undefined;
    const show = async (input: unknown) => {
      const question = clientQuestion(input);
      const route = ctx.ui.router.current();
      if (!question || route.type !== "session" || route.sessionID !== question.sessionID || handled.has(question.id)) return;
      handled.add(question.id);
      currentDialog = question.id;
      const field = question.fields[0];
      const deadline = AbortSignal.timeout(120000);
      let expired = false;
      const expire = () => {
        if (currentDialog !== question.id) return;
        expired = true;
        ctx.ui.dialog.clear();
      };
      deadline.addEventListener("abort", expire, { once: true });
      try {
        let answer: string | undefined;
        if (field.options?.length) {
          answer = await ctx.ui.dialog.select({
            title: question.title,
            current: field.default,
            options: [
              ...field.options.map((option) => ({ title: option.label, value: option.value, description: option.description })),
              ...(field.custom ? [{ title: "Enter another value", value: "" }] : []),
            ],
          });
          if (answer === "" && field.custom) {
            answer = await ctx.ui.dialog.prompt({ title: question.title, description: field.description, value: field.default });
          }
        } else answer = await ctx.ui.dialog.prompt({ title: question.title, description: field.description, value: field.default });
        if (expired) return;
        if (answer === undefined) await ctx.client.session.form.cancel({ sessionID: question.sessionID, formID: question.id });
        else await ctx.client.session.form.reply({ sessionID: question.sessionID, formID: question.id, answer: { value: answer } });
      } finally {
        deadline.removeEventListener("abort", expire);
        if (currentDialog === question.id) currentDialog = undefined;
      }
    };
    const receive = (value: unknown) => {
      void show(value).catch(() => ctx.ui.toast.show({ title: "Memory", message: "Use the native memory question to continue.", variant: "error" }));
    };
    const stop = ctx.data.on("form.created", (event) => receive(event.data.form));
    const stopStatus = ctx.client.rpc(MemoryEvents).events.on("status", async (event) => {
      const route = ctx.ui.router.current();
      if (route.type !== "session" || route.sessionID !== event.data.sessionID) return;
      if (event.data.message) await ctx.client.rpc(MemoryEvents).acknowledge({ sessionID: route.sessionID, sequence: event.data.sequence }, { location: event.location }).catch(() => undefined);
      const message = event.data.message || (event.data.phase === "observing" ? "Observing conversation" : event.data.phase === "consolidating" ? "Consolidating observations" : "");
      if (message) ctx.ui.toast.show({
        title: "Memory", message,
        variant: event.data.phase === "error" ? "error" : event.data.phase === "idle" ? "success" : "info",
      });
    });
    const removeSlot = ctx.ui.slot({
      append: "app",
      render: () => {
        createEffect(() => {
          const route = ctx.ui.router.current();
          if (route.type !== "session") return;
          for (const form of ctx.data.session.form.list(route.sessionID, ctx.location) ?? []) receive(form);
        });
        return null;
      },
    });
    return () => {
      stop();
      stopStatus();
      removeSlot();
      if (currentDialog) ctx.ui.dialog.clear();
    };
  },
});
