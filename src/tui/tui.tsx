import { Plugin } from "@opencode/plugin/tui"
import type { Context, Dialog } from "@opencode/plugin/tui/context"
import { Schema } from "effect"
import type { Accessor } from "solid-js"
import { createEffect, createSignal } from "solid-js"

import { CONFIRM_NO, CONFIRM_YES, TUI_PLUGIN_ID } from "#src/opencode/ui/constants"
import { AskEventInput, memoryUiDefinition, NotifyEventInput, StatusEventInput } from "#src/opencode/ui/contract"
import { terminalToastVariant } from "#src/opencode/ui/toast"
import type { AskRequest, ClientHello, RawAnswer } from "#src/opencode/ui/types"

interface TuiCalls {
  hello(hello: ClientHello): void
  answer(answer: TuiAnswer): void
}

interface TuiAnswer {
  requestID: string
  value: RawAnswer
}

export default Plugin.define({
  id: TUI_PLUGIN_ID,
  setup: (context) => runPlugin(context),
})

async function runPlugin(context: Context): Promise<void> {
  const instance = `tui-${process.pid}`
  const rpc = context.client.rpc(memoryUiDefinition())
  const [status, setStatus] = createSignal<string | null>(null)
  const calls: TuiCalls = {
    hello: (hello) => void rpc.hello?.(hello),
    answer: (answer) => void rpc.answer?.(answer),
  }

  rpc.events.on("ask", (event) => {
    if (!Schema.is(AskEventInput)(event.data)) return
    const asked = event.data
    if (asked.target !== instance) return
    void answerOnce(calls, context.ui.dialog, asked)
  })
  rpc.events.on("notify", (event) => {
    if (!Schema.is(NotifyEventInput)(event.data)) return
    const notice = event.data
    context.ui.toast.show({
      message: notice.message,
      variant: terminalToastVariant(notice.level),
      sessionID: notice.sessionID,
    })
  })
  rpc.events.on("status", (event) => {
    if (!Schema.is(StatusEventInput)(event.data)) return
    setStatus(event.data.text)
  })
  context.data.on("session.viewed", (event) =>
    calls.hello({ client: "tui", instance, sessionID: event.data.sessionID }),
  )
  createEffect(() => {
    const route = context.ui.router.current()
    if (route.type === "session") calls.hello({ client: "tui", instance, sessionID: route.sessionID })
  })
  context.ui.slot({ append: "prompt.footer.status", render: () => renderStatus(status) })
  announceActive(context, calls, instance)
}

async function answerOnce(calls: TuiCalls, dialog: Dialog, asked: AskRequest): Promise<void> {
  const value = await askInDialog(dialog, asked)
  calls.answer({ requestID: asked.requestID, value })
}

async function askInDialog(dialog: Dialog, asked: AskRequest): Promise<RawAnswer> {
  if (asked.kind === "confirm") {
    const confirmed = await dialog.confirm({
      title: asked.title,
      message: asked.message,
      label: { confirm: CONFIRM_YES, cancel: CONFIRM_NO },
    })
    if (typeof confirmed === "boolean") return confirmed
    return null
  }
  if (asked.kind === "input") {
    const text = await dialog.prompt({ title: asked.title, description: asked.message, placeholder: asked.message })
    if (typeof text === "string") return text
    return null
  }
  const chosen = await dialog.select<string>({ title: asked.title, options: selectOptions(asked) })
  if (typeof chosen === "string") return chosen
  return null
}

function selectOptions(asked: AskRequest) {
  return asked.options.map((option) => ({ title: option.title, value: option.value }))
}

function renderStatus(status: Accessor<string | null>) {
  const text = status()
  if (typeof text === "string") return <text>{text}</text>
  return null
}

function announceActive(context: Context, calls: TuiCalls, instance: string): void {
  for (const tab of context.ui.tabs.list()) {
    if (!tab.active) continue
    calls.hello({ client: "tui", instance, sessionID: tab.sessionID })
  }
}
