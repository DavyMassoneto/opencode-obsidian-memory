import { existsSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

const DESKTOP_BINARY_NAME = join("ai.opencode.desktop", "OpenCode.exe")

function desktopCandidates(): string[] {
  const candidates: string[] = []
  const localAppData = process.env.LOCALAPPDATA
  if (typeof localAppData === "string" && localAppData.trim().length > 0) {
    candidates.push(join(localAppData, "Programs", DESKTOP_BINARY_NAME))
  }
  candidates.push(join(homedir(), "AppData", "Local", "Programs", DESKTOP_BINARY_NAME))
  for (const programFiles of [process.env.ProgramFiles, process.env["ProgramFiles(x86)"]]) {
    if (typeof programFiles === "string" && programFiles.trim().length > 0) {
      candidates.push(join(programFiles, DESKTOP_BINARY_NAME))
    }
  }
  return candidates
}

export function desktopBinary(): string {
  const override = process.env.OPENCODE_DESKTOP_BIN
  if (typeof override === "string" && override.trim().length > 0) return override
  const candidates = desktopCandidates()
  const installed = candidates.find((candidate) => existsSync(candidate))
  if (installed) return installed
  const [first] = candidates
  if (typeof first === "string") return first
  throw new Error("The desktop E2E has no candidate path for the OpenCode desktop app")
}

export function desktopAvailable(): boolean {
  const override = process.env.OPENCODE_DESKTOP_BIN
  if (typeof override === "string" && override.trim().length > 0) return existsSync(override)
  return desktopCandidates().some((candidate) => existsSync(candidate))
}
