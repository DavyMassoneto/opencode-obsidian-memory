import { spawn } from "node:child_process";
import { once } from "node:events";
import { expect, it } from "vitest";
import { stopProcessTree } from "../helpers/processes.ts";

it("stops the actual descendant server and closes inherited pipes before returning", async () => {
  const server = 'const net=require("node:net");const s=net.createServer();s.listen(0,"127.0.0.1",()=>console.log(s.address().port));';
  const parent = spawn(process.execPath, ["-e", `require("node:child_process").spawn(process.execPath,["-e",${JSON.stringify(server)}],{stdio:["ignore","inherit","inherit"]});`], {
    detached: process.platform !== "win32", stdio: ["ignore", "pipe", "pipe"],
  });
  let closed = false;
  parent.once("close", () => { closed = true; });
  try {
    await once(parent.stdout, "data", { signal: AbortSignal.timeout(5000) });
    await stopProcessTree(parent);
    expect(closed).toBe(true);
  } finally {
    if (process.platform !== "win32" && parent.pid) {
      try { process.kill(-parent.pid, "SIGTERM"); } catch (error) {
        if (!(error instanceof Error && "code" in error && error.code === "ESRCH")) throw error;
      }
    }
  }
});
