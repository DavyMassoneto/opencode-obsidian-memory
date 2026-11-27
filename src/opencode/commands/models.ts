import type { ChatModelReference } from "#src/usecases"
import { CURRENT_MARK, IN_USE_MARK, PRICE_DECIMALS, PRICE_SEPARATOR } from "./constants.ts"
import type { ChatModelOption, CommandUi, CurrentModel, ModelChoice } from "./types.ts"

export function priceText(value: number): string {
  return `$${Number(value.toFixed(PRICE_DECIMALS))}`
}

export function modelLabel(option: ChatModelOption, mark: string | null): string {
  const base = `${option.reference.provider}/${option.reference.id}`
  if (!mark) return withPrices(base, option)
  return withPrices(`${base} ${mark}`, option)
}

export function modelChoices(
  options: readonly ChatModelOption[],
  current: CurrentModel,
  inUse: CurrentModel,
): ModelChoice[] {
  const first = firstChoice(options, current, inUse)
  const others = options
    .filter((option) => !first || !sameModel(option, first.reference))
    .sort(byPrice)
    .map((option) => ({ label: modelLabel(option, null), reference: option.reference, current: false }))
  if (!first) return others
  return [first, ...others]
}

export async function chooseModel(
  ui: CommandUi,
  sessionID: string,
  options: readonly ChatModelOption[],
  title: string,
  current: CurrentModel,
  inUse: CurrentModel,
): Promise<ChatModelReference | null> {
  const choices = modelChoices(options, current, inUse)
  const answer = await ui.select(
    sessionID,
    title,
    choices.map((choice) => choice.label),
  )
  const chosen = choices.find((choice) => choice.label === answer)
  if (chosen) return chosen.reference
  if (typeof answer === "string" && answer !== "") return null
  const kept = choices.find((choice) => choice.current)
  if (kept) return kept.reference
  return null
}

function withPrices(label: string, option: ChatModelOption): string {
  if (!option.cost) return label
  const prices = `${priceText(option.cost.input)} in / ${priceText(option.cost.output)} out per 1M tokens`
  return `${label}${PRICE_SEPARATOR}${prices}`
}

function sameModel(option: ChatModelOption, current: CurrentModel): boolean {
  return option.reference.provider === current.provider && option.reference.id === current.id
}

function inputPrice(option: ChatModelOption): number {
  if (option.cost) return option.cost.input
  return Number.POSITIVE_INFINITY
}

function byPrice(left: ChatModelOption, right: ChatModelOption): number {
  const leftPrice = inputPrice(left)
  const rightPrice = inputPrice(right)
  if (leftPrice === rightPrice) return 0
  if (leftPrice < rightPrice) return -1
  return 1
}

function firstChoice(
  options: readonly ChatModelOption[],
  current: CurrentModel,
  inUse: CurrentModel,
): ModelChoice | null {
  let first = current
  let mark = CURRENT_MARK
  if (typeof current.provider !== "string" || typeof current.id !== "string") {
    first = inUse
    mark = IN_USE_MARK
  }
  if (typeof first.provider !== "string" || typeof first.id !== "string") return null
  const reference: ChatModelReference = { provider: first.provider, id: first.id }
  let shown: ChatModelOption = { reference, cost: null }
  const known = options.find((option) => sameModel(option, first))
  if (known) shown = known
  return { label: modelLabel(shown, mark), reference, current: true }
}
