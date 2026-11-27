import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import pty from "@lydell/node-pty"
import { Terminal } from "@xterm/headless"
import { onTestFinished } from "vitest"

const DEFAULT_COLUMNS = 120
const DEFAULT_ROWS = 35
const DEFAULT_TIMEOUT_MS = 120_000

export type ScreenPredicate = (screen: string) => boolean
export type ScreenSink = (screen: string) => void
export type ScreenFailure = (error: Error) => void
export type ExitSink = (code: number) => void

export interface TuiTerminalOptions {
  binary: string
  cwd: string
  env: NodeJS.ProcessEnv
  columns?: number
  rows?: number
}

export interface TuiTerminal {
  screen(): string
  until(predicate: ScreenPredicate, description: string, timeoutMs?: number): Promise<string>
  visible(description: string, timeoutMs?: number): Promise<string>
  write(data: string): void
  exited(): Promise<number>
  kill(): Promise<void>
}

interface ScreenWaiter {
  predicate: ScreenPredicate
  description: string
  resolve: ScreenSink
  reject: ScreenFailure
  timer: NodeJS.Timeout
}

export function startTuiTerminal(options: TuiTerminalOptions): TuiTerminal {
  let columns = DEFAULT_COLUMNS
  if (typeof options.columns === "number") columns = options.columns
  let rows = DEFAULT_ROWS
  if (typeof options.rows === "number") rows = options.rows
  const terminal = new Terminal({ cols: columns, rows, allowProposedApi: true })
  const child = pty.spawn(options.binary, ["--standalone"], {
    name: "xterm-256color",
    cols: columns,
    rows,
    cwd: options.cwd,
    env: { ...options.env, TERM: "xterm-256color" },
  })
  const waiters: ScreenWaiter[] = []
  const pending: string[] = []
  const exitWaiters: ExitSink[] = []
  const exitCodes: number[] = []
  let rendering = false

  function screen(): string {
    const lines: string[] = []
    for (let index = 0; index < terminal.buffer.active.length; index += 1) {
      const line = terminal.buffer.active.getLine(index)
      if (line) {
        lines.push(line.translateToString(true))
        continue
      }
      lines.push("")
    }
    return lines.join("\n")
  }

  function settle(): void {
    if (exitCodes.length > 0) {
      const code = exitCodes[0]
      for (const waiter of waiters.splice(0)) {
        clearTimeout(waiter.timer)
        waiter.reject(new Error(`The TUI exited with code ${String(code)} before showing ${waiter.description}`))
      }
      return
    }
    const text = screen()
    for (const waiter of [...waiters]) {
      if (!waiter.predicate(text)) continue
      waiters.splice(waiters.indexOf(waiter), 1)
      clearTimeout(waiter.timer)
      waiter.resolve(text)
    }
  }

  function render(): void {
    if (rendering) return
    const next = pending.shift()
    if (typeof next !== "string") return
    rendering = true
    terminal.write(next, () => {
      rendering = false
      settle()
      render()
    })
  }

  child.onData((data) => {
    pending.push(data)
    render()
  })
  child.onExit((event) => {
    exitCodes.push(event.exitCode)
    settle()
    for (const waiter of exitWaiters.splice(0)) waiter(event.exitCode)
  })

  function until(predicate: ScreenPredicate, description: string, timeoutMs?: number): Promise<string> {
    let deadline = DEFAULT_TIMEOUT_MS
    if (typeof timeoutMs === "number") deadline = timeoutMs
    if (exitCodes.length > 0) {
      return Promise.reject(new Error(`The TUI exited with code ${String(exitCodes[0])} before showing ${description}`))
    }
    return new Promise((resolve, reject) => {
      const waiter: ScreenWaiter = {
        predicate,
        description,
        resolve,
        reject,
        timer: setTimeout(() => {
          const index = waiters.indexOf(waiter)
          if (index >= 0) waiters.splice(index, 1)
          reject(new Error(`The TUI did not show ${description} in ${deadline} ms. Screen:\n${screen()}`))
        }, deadline),
      }
      waiters.push(waiter)
      settle()
    })
  }

  function visible(text: string, timeoutMs?: number): Promise<string> {
    return until((current) => current.includes(text), text, timeoutMs)
  }

  return {
    screen,
    until,
    visible,
    write: (data) => {
      child.write(data)
    },
    exited: () => {
      const [code] = exitCodes
      if (typeof code === "number") return Promise.resolve(code)
      return new Promise((resolve) => exitWaiters.push(resolve))
    },
    kill: async () => {
      if (exitCodes.length > 0) {
        terminal.dispose()
        return
      }
      const finished = new Promise<void>((resolve) => child.onExit(() => resolve()))
      child.kill()
      await finished
      terminal.dispose()
    },
  }
}

export async function useTuiFolder(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), "opencode-tui-test-"))
  onTestFinished(() => rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }))
  return folder
}
