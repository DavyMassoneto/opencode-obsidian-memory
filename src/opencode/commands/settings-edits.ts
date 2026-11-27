import { parseSettingNumber } from "#src/usecases"
import { NONE_WORD, THINKING_LEVELS } from "./constants.ts"
import { chooseModel } from "./models.ts"
import { saveChange } from "./settings-save.ts"
import type { LineEdit, ModelEditSpec, NumberEditSpec, ThinkingEditSpec } from "./types.ts"

export function modelEdit(spec: ModelEditSpec): LineEdit {
  return async (env) => {
    const models = await env.catalog.chatModels()
    const chosen = await chooseModel(env.ui, env.sessionID, models, spec.title, spec.current, {})
    if (!chosen) return
    if (chosen.provider === spec.current.provider && chosen.id === spec.current.id) return
    await saveChange(env, {
      change: { kind: spec.kind, model: chosen },
      what: `${spec.what} is now ${chosen.provider}/${chosen.id}`,
      reload: false,
    })
  }
}

export function thinkingEdit(spec: ThinkingEditSpec): LineEdit {
  return async (env) => {
    const answer = await env.ui.select(env.sessionID, spec.title, THINKING_LEVELS)
    const value = THINKING_LEVELS.find((level) => level === answer)
    if (!value || value === spec.current) return
    await saveChange(env, {
      change: { kind: "thinking", role: spec.role, value },
      what: `${spec.what} is now ${value}`,
      reload: false,
    })
  }
}

export function numberEdit(spec: NumberEditSpec): LineEdit {
  return async (env) => {
    const answer = await env.ui.input(env.sessionID, spec.title, spec.current)
    if (typeof answer !== "string" || answer.trim() === "") return
    const typed = answer.trim()
    if (spec.clear && typed.toLowerCase() === NONE_WORD) {
      await saveChange(env, { change: spec.clear, what: `${spec.what} is now not set`, reload: false })
      return
    }
    const parsed = parseSettingNumber(typed, spec.kind)
    if (!parsed.succeeded) return env.ui.notify(env.sessionID, `${spec.what}: ${parsed.problems.join("; ")}`, "error")
    await saveChange(env, { change: spec.change(parsed.output), what: `${spec.what} is now ${typed}`, reload: false })
  }
}
