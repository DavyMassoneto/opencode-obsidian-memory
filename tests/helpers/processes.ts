import { spawnSync, type ChildProcess } from "node:child_process";
import { once } from "node:events";

export async function stopProcessTree(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) {
    if (child.stdout?.closed !== false && child.stderr?.closed !== false) return;
  }
  if (!child.pid) throw new Error("Owned process has no PID");
  const closed = once(child, "close", { signal: AbortSignal.timeout(10000) });
  if (process.platform === "win32") {
    const result = spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { encoding: "utf8", timeout: 10000 });
    if (result.error || result.status !== 0) throw new Error(result.stderr || result.error?.message || "Owned process tree termination failed");
    console.log(result.stdout.trim());
  } else {
    process.kill(-child.pid, "SIGTERM");
  }
  await closed;
  console.log(JSON.stringify({ phase: "owned-process-tree-closed", pid: child.pid }));
}
