import { Plugin } from "@opencode/plugin/gui";
import { createEffect, createSignal, For, onCleanup, Show } from "solid-js";
import { clientQuestion } from "./client-question.ts";
import { MemoryEvents } from "./rpc.ts";

export default Plugin.define({
  setup(ctx) {
    const handled = new Set<string>();
    const closes = new Set<() => void>();
    createEffect(() => {
      const session = ctx.sessions.current();
      const client = ctx.client;
      if (!session || !session.server.builtin) return;
      let toast: ReturnType<typeof ctx.toast.show> | undefined;
      const stop = client.rpc(MemoryEvents).events.on("status", async (event) => {
        if (event.data.sessionID !== session.id) return;
        if (event.data.message) await client.rpc(MemoryEvents).acknowledge({ sessionID: session.id, sequence: event.data.sequence }, { location: event.location }).catch(() => undefined);
        toast?.dismiss();
        const busy = event.data.phase === "observing" || event.data.phase === "consolidating";
        const message = event.data.message || (event.data.phase === "observing" ? "Observing conversation" : event.data.phase === "consolidating" ? "Consolidating observations" : "");
        if (message) toast = ctx.toast.show({
          title: "Memory", description: message, persistent: busy,
          variant: busy ? "loading" : event.data.phase === "error" ? "error" : "success",
        });
      });
      onCleanup(() => {
        stop();
        toast?.dismiss();
      });
    });
    const show = async (input: unknown) => {
      const question = clientQuestion(input);
      const session = ctx.sessions.current();
      const ownServer = ctx.servers.list().map((id) => ctx.servers.get(id)).find((server) => server?.builtin);
      if (
        !question || !session || session.id !== question.sessionID || handled.has(question.id) ||
        (!session.server.builtin && session.server.url !== ownServer?.url)
      ) return;
      handled.add(question.id);
      const field = question.fields[0];
      let expired = false;
      const deadline = AbortSignal.timeout(120000);
      let close: (() => void) | undefined;
      const expire = () => {
        expired = true;
        close?.();
      };
      const answer = await new Promise<string | undefined>((resolve) => {
        const handle = ctx.dialogs.open((dialog) => {
          const [value, setValue] = createSignal(field.default ?? field.options?.[0]?.value ?? "");
          const [custom, setCustom] = createSignal(false);
          onCleanup(() => resolve(undefined));
          return (
            <ctx.ui.Dialog title={question.title} description={field.description} size="large">
              <form onSubmit={(event) => {
                event.preventDefault();
                resolve(value());
                dialog.close();
              }}>
                <Show when={field.options?.length && !custom()} fallback={
                  <textarea aria-label={question.title} autofocus rows={8} value={value()}
                    onInput={(event) => setValue(event.currentTarget.value)}
                    style={{ width: "100%", "white-space": "pre-wrap" }} />
                }>
                  <select aria-label={question.title} autofocus value={value()} onChange={(event) => {
                    if (event.currentTarget.value === "" && field.custom) setCustom(true);
                    else setValue(event.currentTarget.value);
                  }}>
                    <For each={field.options}>{(option) => <option value={option.value}>{option.label}{option.description ? ` — ${option.description}` : ""}</option>}</For>
                    <Show when={field.custom}><option value="">Enter another value</option></Show>
                  </select>
                </Show>
                <div style={{ display: "flex", gap: "8px", "justify-content": "flex-end" }}>
                  <ctx.ui.Button onClick={() => dialog.close()}>Cancel</ctx.ui.Button>
                  <ctx.ui.Button variant="contrast" type="submit" disabled={!value().trim()}>Continue</ctx.ui.Button>
                </div>
              </form>
            </ctx.ui.Dialog>
          );
        });
        close = () => handle.close();
        closes.add(close);
        deadline.addEventListener("abort", expire, { once: true });
      });
      deadline.removeEventListener("abort", expire);
      if (close) closes.delete(close);
      if (expired) return;
      if (answer === undefined) await ctx.client.session.form.cancel({ sessionID: question.sessionID, formID: question.id });
      else await ctx.client.session.form.reply({ sessionID: question.sessionID, formID: question.id, answer: { value: answer } });
    };
    const receive = (value: unknown) => {
      void show(value).catch(() => ctx.toast.show({ title: "Memory", description: "Use the native memory question to continue." }));
    };
    createEffect(() => {
      const client = ctx.client;
      const cancellation = new AbortController();
      void (async () => {
        try {
          for await (const event of client.event.subscribe({ types: ["form.created"], signal: cancellation.signal })) {
            if (event.type === "form.created") receive(event.data.form);
          }
        } catch {
          if (!cancellation.signal.aborted) ctx.toast.show({ title: "Memory", description: "Memory dialogs are available through the native question form." });
        }
      })();
      onCleanup(() => cancellation.abort());
    });
    createEffect(() => {
      const session = ctx.sessions.current();
      if (session) void ctx.client.session.form.list({ sessionID: session.id }).then((forms) => forms.forEach(receive)).catch(() => undefined);
    });
    return () => {
      for (const close of closes) close();
    };
  },
});
