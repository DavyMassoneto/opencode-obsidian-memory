import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { join } from "node:path";
import { mkdir } from "node:fs/promises";
import { vaultFixture } from "./disk.ts";
import { stopProcessTree } from "./processes.ts";
import { inspectWindowsHandles } from "./windows-handles.ts";

export async function startLaya() {
  const sharedEndpoint = process.env.MEMORY_TEST_LAYA_ENDPOINT;
  const sharedRoot = process.env.MEMORY_TEST_LAYA_ROOT;
  if (sharedEndpoint && sharedRoot) {
    const response = await fetch(new URL("/health", sharedEndpoint), { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`Shared real Laya health failed: ${response.status}`);
    console.log(JSON.stringify({ phase: "laya-lease", endpoint: sharedEndpoint, root: sharedRoot, ownsProcess: false }));
    return { endpoint: sharedEndpoint, root: sharedRoot, stop: async () => undefined };
  }
  const started = performance.now();
  const { root } = await vaultFixture();
  const home = join(root, "home");
  const cache = process.env.MEMORY_TEST_MODEL_CACHE ?? join(root, "cache");
  await mkdir(home);
  await mkdir(cache, { recursive: true });
  const listener = createServer();
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  const address = listener.address();
  if (!address || typeof address === "string") throw new Error("Expected TCP listener");
  const port = address.port;
  await new Promise<void>((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  const endpoint = `http://127.0.0.1:${port}/v1/systemone`;
  console.log(JSON.stringify({ home, cache, endpoint, model: "multilingual", laya: "0.4.8", credentials: "none", remote: "https://pypi.org; https://huggingface.co" }));
  const child = spawn("uv", ["run", "--no-project", "--python", "3.12",
    ...(process.platform === "darwin" ? [] : ["--index", "https://download.pytorch.org/whl/cpu"]),
    "--with", "laya[serve]==0.4.8", "laya-serve"], {
    cwd: root, detached: process.platform !== "win32",
    env: {
      PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
      HOME: home, USERPROFILE: home, XDG_CACHE_HOME: cache, HF_HOME: join(cache, "huggingface"),
      UV_CACHE_DIR: join(cache, "uv"), UV_PYTHON_INSTALL_DIR: join(cache, "python"),
      LAYA_HOST: "127.0.0.1", LAYA_PORT: String(port), LAYA_MODELS: "multilingual",
      LAYA_DEVICE: "cpu", LAYA_THREADS: "2", LAYA_MAX_LOADED: "1",
      TOKENIZERS_PARALLELISM: "false",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const stop = async () => {
    try {
      await inspectWindowsHandles(root);
    } finally {
      await stopProcessTree(child);
    }
  };
  try {
    await new Promise<void>((resolve, reject) => {
      let output = "";
      const signal = AbortSignal.timeout(240000);
      signal.addEventListener("abort", () => reject(new Error("Real Laya did not become ready within four minutes")), { once: true });
      const receive = (chunk: Buffer) => {
        output = (output + chunk.toString()).slice(-8000);
        if (output.includes("Application startup complete")) resolve();
      };
      child.stdout.on("data", receive);
      child.stderr.on("data", receive);
      child.once("error", reject);
      child.once("exit", (code) => reject(new Error(`Real Laya exited before readiness: ${code}; ${output}`)));
    });
    const health = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(10000) });
    if (!health.ok) throw new Error(`Real Laya health failed: ${health.status}`);
    console.log(JSON.stringify({ phase: "laya-startup", seconds: (performance.now() - started) / 1000, endpoint }));
    return { endpoint, root, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}
