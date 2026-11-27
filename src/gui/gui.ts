import type { Cleanup, ComposerPillView, Dialogs } from "@opencode/plugin/gui"
import { ComposerPill, createKeyed, Plugin } from "@opencode/plugin/gui"
import { Schema } from "effect"
import { createSignal } from "solid-js"

import { CONFIRM_NO, CONFIRM_YES } from "#src/opencode/ui/constants"
import { AskEventInput, memoryUiDefinition, NotifyEventInput, StatusEventInput } from "#src/opencode/ui/contract"
import { desktopToast } from "#src/opencode/ui/toast"
import type { AskRequest, RawAnswer } from "#src/opencode/ui/types"
import { GUI_INSTANCE_PREFIX, STATUS_PILL_ID } from "./constants.ts"

export default Plugin.define({
  setup(ctx) {
    const instance = `${GUI_INSTANCE_PREFIX}${crypto.randomUUID()}`
    const rpc = ctx.client.rpc(memoryUiDefinition())
    const [statuses, setStatuses] = createSignal<ReadonlyMap<string, string | null>>(new Map())
    const stops: Cleanup[] = []

    stops.push(
      rpc.events.on("ask", (event) => {
        if (!Schema.is(AskEventInput)(event.data)) return
        const asked = event.data
        if (asked.target !== instance) return
        void askInDialogs(ctx.dialogs, asked).then((value) => rpc.answer?.({ requestID: asked.requestID, value }))
      }),
    )
    stops.push(
      rpc.events.on("notify", (event) => {
        if (!Schema.is(NotifyEventInput)(event.data)) return
        ctx.toast.show(desktopToast(event.data.message, event.data.level))
      }),
    )
    stops.push(
      rpc.events.on("status", (event) => {
        if (!Schema.is(StatusEventInput)(event.data)) return
        const update = event.data
        setStatuses((current) => withStatus(current, update.sessionID, update.text))
      }),
    )
    createKeyed(
      () => ctx.sessions.current()?.id,
      (sessionID) => void rpc.hello?.({ client: "gui", instance, sessionID }),
    )
    stops.push(ctx.add(ComposerPill, { id: STATUS_PILL_ID, show: (input) => statusPill(statuses(), input.session.id) }))
    return () => {
      for (const stop of stops) stop()
    }
  },
})

async function askInDialogs(dialogs: Dialogs, asked: AskRequest): Promise<RawAnswer> {
  if (asked.kind === "confirm") return dialogs.confirm(confirmOf(asked))
  if (asked.kind === "input") {
    const text = await dialogs.prompt(promptOf(asked))
    if (typeof text === "string") return text
    return null
  }
  const chosen = await dialogs.select<string>(selectOf(asked))
  if (typeof chosen === "string") return chosen
  return null
}

function confirmOf(asked: AskRequest) {
  return { title: asked.title, description: asked.message, confirm: CONFIRM_YES, cancel: CONFIRM_NO }
}

function promptOf(asked: AskRequest) {
  return { title: asked.title, description: asked.message, placeholder: asked.message }
}

function selectOf(asked: AskRequest) {
  return {
    title: asked.title,
    options: asked.options.map((option) => ({ title: option.title, value: option.value })),
  }
}

function withStatus(
  current: ReadonlyMap<string, string | null>,
  sessionID: string,
  text: string | null,
): ReadonlyMap<string, string | null> {
  const next = new Map(current)
  next.set(sessionID, text)
  return next
}

function statusPill(statuses: ReadonlyMap<string, string | null>, sessionID: string): ComposerPillView | undefined {
  const text = statuses.get(sessionID)
  if (typeof text !== "string") return undefined
  return { label: text }
}
