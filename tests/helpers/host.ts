import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { OpenCode, type SessionMessageInfo } from "@opencode/client";
import { Service } from "@opencode/client/service";
import { parse } from "jsonc-parser";
import { z } from "zod";
import { Configuration, setupConfig } from "../../src/services/config.ts";

const require = createRequire(import.meta.url);
const executionMetadata = z.object({
  toolCalls: z.array(z.object({ tool: z.string(), status: z.enum(["completed", "error"]) })),
});

export function toolExecutions(messages: readonly SessionMessageInfo[]) {
  return messages.flatMap((message) => message.type === "assistant" ? message.content.flatMap((part) => {
    if (part.type !== "tool" || !["completed", "error"].includes(part.state.status)) return [];
    if (part.name !== "execute") return [{ tool: part.name, status: part.state.status }];
    if (!("metadata" in part.state)) return [];
    return executionMetadata.parse(part.state.metadata).toolCalls;
  }) : []);
}
const userProvider = z.object({
  providers: z.object({
    omniroute: z.object({
      settings: z.object({ baseURL: z.url(), apiKey: z.string().optional() }),
    }),
  }),
});

async function credentials() {
  let url = process.env.OMNIROUTE_URL;
  let key = process.env.OMNIROUTE_API_KEY;
  if (url && key) return { url, key };
  const home = process.env.OPENCODE_CREDENTIAL_HOME;
  if (!home) throw new Error("OMNIROUTE_URL and OMNIROUTE_API_KEY are required");
  const candidates = ["opencode.jsonc", "opencode.json"].map((name) => join(home, ".config", "opencode", name));
  const path = candidates.find((candidate) => existsSync(candidate));
  if (path) {
    const value: unknown = parse(await readFile(path, "utf8"));
    const provider = userProvider.parse(value).providers.omniroute;
    url ??= provider.settings.baseURL;
    if (!key && provider.settings.apiKey) {
      const reference = /^\{file:([^}]+)\}$/.exec(provider.settings.apiKey);
      const file = reference?.[1];
      if (file) {
        const location = file.startsWith("~/") ? join(home, file.slice(2)) : resolve(dirname(path), file);
        key = (await readFile(location, "utf8")).trim();
      } else {
        const environment = /^\{env:([^}]+)\}$/.exec(provider.settings.apiKey)?.[1];
        key = environment ? process.env[environment] : provider.settings.apiKey;
      }
    }
  }
  if (!key) {
    const database = new DatabaseSync(join(home, ".local", "share", "opencode", "opencode.db"), { readOnly: true });
    try {
      const row = database.prepare("SELECT value FROM credential WHERE integration_id = ? AND active = 1").get("omniroute");
      const found = z.object({ value: z.string() }).safeParse(row);
      if (found.success) {
        const value: unknown = JSON.parse(found.data.value);
        key = z.strictObject({ type: z.literal("key"), key: z.string() }).parse(value).key;
      }
    } finally {
      database.close();
    }
  }
  if (!url || !key) throw new Error("A real OmniRoute endpoint and key are required");
  return { url, key };
}

export async function startHost(options?: { keepTokens?: number }) {
  return launchHost(await credentials(), ".", options);
}

export async function startOfflineHost(packagePath?: string) {
  return launchHost(undefined, packagePath);
}

async function typesafeKey(): Promise<string | undefined> {
  if (process.env.TYPESAFE_API_KEY) return process.env.TYPESAFE_API_KEY;
  const home = process.env.OPENCODE_CREDENTIAL_HOME;
  if (!home) return undefined;
  const path = join(home, ".local", "share", "opencode", "opencode.db");
  if (!existsSync(path)) return undefined;
  const database = new DatabaseSync(path, { readOnly: true });
  try {
    const row = database.prepare("SELECT value FROM credential WHERE integration_id = ? AND active = 1").get("typesafe");
    if (!row) return undefined;
    const encoded = z.object({ value: z.string() }).parse(row).value;
    const value: unknown = JSON.parse(encoded);
    return z.strictObject({ type: z.literal("key"), key: z.string() }).parse(value).key;
  } finally {
    database.close();
  }
}

async function launchHost(authorization: { url: string; key: string } | undefined, packagePath = ".", options?: { keepTokens?: number }) {
  const decisionKey = authorization ? await typesafeKey() : undefined;
  const packageDirectory = await realpath(resolve(packagePath));
  const temporary = await realpath(tmpdir());
  const root = await mkdtemp(join(temporary, "memory-host-"));
  const home = join(root, "home");
  const configuration = join(root, "config");
  const project = join(root, "project");
  const vault = join(root, "vault");
  for (const path of [home, configuration, project, vault]) {
    const resolved = relative(temporary, path);
    if (resolved === ".." || resolved.startsWith(`..${sep}`) || isAbsolute(resolved)) {
      throw new Error("Host profile must be isolated");
    }
  }
  console.log(JSON.stringify({ home, configuration, project, vault, database: ":memory:", remote: authorization ? new URL(authorization.url).origin : "none; no provider credentials resolved" }));
  for (const path of [home, configuration, project, vault, join(root, "tmp"), join(root, "cache"), join(root, "data"), join(root, "xdg-config")]) {
    await mkdir(path, { recursive: true });
  }
  const model = { provider: "omniroute", id: "cc/claude-haiku-5-5" };
  const memory = new Configuration(join(configuration, "opencode-obsidian-memory"), process.platform === "win32" ? "win32" : process.platform === "darwin" ? "darwin" : "linux");
  await memory.publish(setupConfig(vault, model, model), undefined);
  await writeFile(join(project, "opencode.json"), JSON.stringify({
    plugins: [packageDirectory, ...(!authorization ? [resolve("tests/helpers/no-inference")] : [])],
    ...(options?.keepTokens !== undefined ? { compaction: { keep: { tokens: options.keepTokens } } } : {}),
    ...(authorization ? { model: "omniroute/cc/claude-haiku-5-5", providers: {
      typesafe: {
        name: "TypeSafe", env: ["TYPESAFE_API_KEY"], package: "@opencode/ai/providers/typesafe-ai",
        settings: { baseURL: "https://api.typesafe.ai/v1" },
        models: {
          "jev-1.14.0": {
            name: "Jev 1.14.0", package: "@opencode/ai/providers/typesafe-ai/decisions", type: "decision",
            limit: { context: 64000, output: 0 },
          },
        },
      },
      omniroute: {
        package: "@opencode/ai/providers/openai-compatible",
        env: ["OMNIROUTE_API_KEY"],
        settings: { baseURL: authorization.url },
        models: {
          "cc/claude-haiku-5-5": {
            name: "Claude Haiku 5.5",
            limit: { context: 200000, output: 64000 },
          },
        },
      },
    } } : {}),
  }));
  const binary = process.env.OPENCODE_BIN ?? join(
    dirname(require.resolve(`@opencode/cli-${process.platform === "win32" ? "windows" : process.platform}-${process.arch}/package.json`)), "bin",
    process.platform === "win32" ? "opencode.exe" : "opencode",
  );
  const sandboxed = !authorization && process.platform === "darwin";
  const args = ["serve", "--service", "--hostname", "127.0.0.1", "--port", "0"];
  const child = spawn(sandboxed ? "/usr/bin/sandbox-exec" : binary, sandboxed ? [
    "-p", '(version 1)(allow default)(deny network-outbound)(allow network-outbound (remote ip "localhost:*"))',
    binary, ...args,
  ] : args, {
    cwd: project,
    env: {
      ...process.env,
      HOME: home, USERPROFILE: home,
      OPENCODE_CONFIG_DIR: configuration, OPENCODE_DB: ":memory:",
      XDG_CONFIG_HOME: join(root, "xdg-config"), XDG_DATA_HOME: join(root, "data"),
      XDG_CACHE_HOME: join(root, "cache"), TMPDIR: join(root, "tmp"), TEMP: join(root, "tmp"), TMP: join(root, "tmp"),
      XDG_STATE_HOME: join(root, "state"),
      OMNIROUTE_API_KEY: authorization?.key,
      TYPESAFE_API_KEY: decisionKey,
      MEMORY_TEST_FAILURE_DIAGNOSTICS: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let hostLog = "";
  const captureLog = (chunk: Buffer) => { hostLog += chunk.toString(); };
  child.stdout.on("data", captureLog);
  child.stderr.on("data", captureLog);
  const preserveFailure = async (sessionID: string, responses: readonly string[]) => {
    const destination = await mkdtemp(join(temporary, "memory-failure-"));
    const sanitize = (text: string) => [authorization?.key, decisionKey].reduce<string>(
      (value, key) => key ? value.replaceAll(key, "[REDACTED]") : value, text,
    ).replace(/Bearer\s+\S+/giu, "Bearer [REDACTED]");
    const source = new DatabaseSync(join(memory.directory, "sessions.sqlite"), { readOnly: true });
    const target = new DatabaseSync(join(destination, "ledger.sqlite"));
    try {
      target.exec("CREATE TABLE sessions (id TEXT PRIMARY KEY, revision INTEGER NOT NULL, value TEXT NOT NULL)");
      const rows = z.array(z.object({ id: z.string(), revision: z.number(), value: z.string() })).parse(source.prepare("SELECT id, revision, value FROM sessions").all());
      const insert = target.prepare("INSERT INTO sessions VALUES (?, ?, ?)");
      for (const row of rows) insert.run(row.id, row.revision, sanitize(row.value));
    } finally {
      source.close();
      target.close();
    }
    await writeFile(join(destination, "host.log"), sanitize(hostLog), { mode: 0o600 });
    const helperResponses = hostLog.split("\n").filter((line) => line.startsWith("Memory helper response "));
    await writeFile(join(destination, "model-responses.json"), sanitize(JSON.stringify({ sessionID, responses, helperResponses })), { mode: 0o600 });
    console.log(JSON.stringify({ failureArtifacts: destination, sanitized: true }));
  };
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGTERM");
      await once(child, "exit", { signal: AbortSignal.timeout(10000) });
    }
    await rm(root, { recursive: true, force: true });
  };
  try {
    const url = await new Promise<string>((accept, reject) => {
      let output = "";
      const deadline = AbortSignal.timeout(30000);
      deadline.addEventListener("abort", () => reject(new Error("OpenCode did not announce its listener within 30 seconds")), { once: true });
      const receive = (chunk: Buffer) => {
        output += chunk.toString();
        const match = /http:\/\/127\.0\.0\.1:\d+/.exec(output);
        if (match) accept(match[0]);
      };
      child.stdout.on("data", receive);
      child.stderr.on("data", receive);
      child.once("error", reject);
      child.once("exit", (code) => reject(new Error(`OpenCode exited before readiness: ${code}`)));
    });
    const endpoint = await Service.discover({ file: join(root, "state", "opencode", "service.json"), version: "2.4.1" });
    if (!endpoint || endpoint.url !== url) throw new Error("Private service registration did not match its listener");
    const client = OpenCode.make({ baseUrl: endpoint.url, headers: Service.headers(endpoint) });
    if (!authorization) {
      const admission = await client.session.create({ title: "No-inference policy admission", location: { directory: project } });
      try {
        await client.session.command({ sessionID: admission.id, name: "memory-import", text: "" }, { signal: AbortSignal.timeout(10000) });
        const policies = await client.plugin.list({ location: { directory: project } });
        if (!policies.data.some((entry) => entry.id === "memory-test-no-inference-policy")) throw new Error("Offline inference policy was not loaded");
        console.log(`Offline host safety: real denial hooks installed; external network sandbox=${sandboxed}; no provider/model replacement.`);
      } finally {
        await client.session.remove({ sessionID: admission.id });
      }
    }
    return { client, project, vault, root, configuration: memory, stop, preserveFailure };
  } catch (error) {
    await stop();
    throw error;
  }
}

export async function commandForms(
  client: ReturnType<typeof OpenCode.make>, sessionID: string, name: string,
  answers: readonly ({ title: string } & ({ value: string; cancel?: never } | { cancel: true; value?: never }))[],
) {
  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]);
  const iterator = client.event.subscribe({ types: ["form.created"], signal })[Symbol.asyncIterator]();
  let command: Promise<void> | undefined;
  try {
    const connected = await iterator.next();
    if (connected.done || connected.value.type !== "server.connected") throw new Error("Test form event stream did not connect");
    command = client.session.command({ sessionID, name, text: "" }, { signal });
    const completion = command.then(() => ({ type: "completed" as const }));
    for (const answer of answers) {
      for (;;) {
        const result = await Promise.race([
          iterator.next().then((event) => ({ type: "event" as const, event })),
          completion,
        ]);
        if (result.type === "completed") throw new Error("Command completed before showing its expected form");
        const next = result.event;
        if (next.done) throw new Error("Test form event stream ended");
        if (next.value.type !== "form.created" || next.value.data.form.sessionID !== sessionID) continue;
        const form = next.value.data.form;
        if (form.title !== answer.title) throw new Error(`Expected form ${answer.title}, received ${form.title}`);
        if (answer.cancel) await client.session.form.cancel({ sessionID, formID: form.id }, { signal });
        else await client.session.form.reply({ sessionID, formID: form.id, answer: { value: answer.value } }, { signal });
        break;
      }
    }
    await command;
    await client.experimental.session.wait({ sessionID }, { signal });
  } finally {
    controller.abort();
    await iterator.return?.();
    if (command) await command.catch(() => undefined);
  }
}
