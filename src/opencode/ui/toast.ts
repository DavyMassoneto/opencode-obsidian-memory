import { noticeText } from "./notice-text.ts"
import type { DesktopToast, NotifyLevel } from "./types.ts"

export function terminalToastVariant(level: NotifyLevel): "info" | "warning" | "error" {
  if (level === "warning") return "warning"
  if (level === "error") return "error"
  return "info"
}

export function desktopToast(message: string, level: NotifyLevel): DesktopToast {
  if (level === "error") return { title: message, variant: "error" }
  if (level === "warning") return { title: noticeText(message, level), variant: "default" }
  return { title: message, variant: "default" }
}
