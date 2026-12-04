import { type ChildProcess, execFile } from "node:child_process"
import { promisify } from "node:util"

export function stopServerProcess(child: ChildProcess, pid: number): Promise<void> {
  const gone = typeof child.exitCode === "number" || typeof child.signalCode === "string"
  if (gone) {
    if (process.platform === "win32") return killTree(pid)
    return Promise.resolve()
  }
  const exited = new Promise<void>((resolveExit) => child.once("exit", () => resolveExit()))
  return killTree(pid).then(() => exited)
}

async function killTree(pid: number): Promise<void> {
  if (process.platform !== "win32") {
    process.kill(pid)
    return
  }
  await promisify(execFile)("taskkill", ["/pid", String(pid), "/T", "/F"]).catch(() => undefined)
}
