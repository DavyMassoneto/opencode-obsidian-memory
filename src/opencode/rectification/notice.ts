import type { ObservationsRectified } from "#src/usecases"
import { RECTIFIED_LEAD, UNCHECKED_LEAD, UNCHECKED_TAIL } from "./constants.ts"

export function rectifiedNotice(total: number, material: number, unconfirmed: number): string {
  const lines: string[] = []
  const checked = total - unconfirmed
  if (checked > 0) {
    lines.push(
      `${RECTIFIED_LEAD} ${checked} observation(s): ${material} came from material the assistant read or produced, not from the user.`,
    )
  }
  if (unconfirmed > 0) lines.push(`${unconfirmed} observation(s) remain unconfirmed and are not saved as notes.`)
  return lines.join(" ")
}

export function uncheckedNotice(observations: number): string {
  return `${UNCHECKED_LEAD} ${observations} observation(s) ${UNCHECKED_TAIL}`
}

export function rectificationOutcomeNotice(observations: ObservationsRectified["observations"]): string {
  const settled = observations.filter(
    (observation) => observation.origin !== "material" || typeof observation.content === "string",
  )
  const material = settled.filter((observation) => observation.origin === "material").length
  const unconfirmed = settled.filter((observation) => observation.origin === "unconfirmed").length
  return rectifiedNotice(settled.length, material, unconfirmed)
}
