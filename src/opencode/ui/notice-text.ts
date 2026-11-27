import type { NotifyLevel } from "./types.ts"

export function noticeText(message: string, level: NotifyLevel): string {
  if (level === "warning") return `Warning: ${message}`
  if (level === "error") return `Error: ${message}`
  return message
}
