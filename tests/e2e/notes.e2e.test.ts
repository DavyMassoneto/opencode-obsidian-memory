import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { startHost, toolExecutions } from "#test-helpers";

it("loads the actual package and executes all six tools through the real model", async () => {
  const host = await startHost();
  try {
    const session = await host.client.session.create({
      title: "Real memory lifecycle", location: { directory: host.project },
      model: { providerID: "omniroute", id: "cc/claude-haiku-5-5" },
      permissions: [{ action: "*", resource: "*", effect: "allow" }],
    });
    await host.client.session.prompt({
      sessionID: session.id,
      text: `Use the six memory tools, in order, without shell or filesystem tools.
I explicitly authorize remembering, changing, replacing and retiring these harmless test memories in the global vault.
1. memory_add: vault global, folder tools, statement "Prefer concise answers", type rule, body "Answer with concise summaries.", dontForget true.
2. memory_search: query "concise summaries", vault global.
3. memory_get: vault global, path "tools/Prefer concise answers.md".
4. memory_update: vault global, path "tools/Prefer concise answers.md", body "Answer concisely and include exact commands.", dontForget false.
5. memory_succeed: vault global, path "tools/Prefer concise answers.md", folder tools, statement "Prefer concise actionable answers", type rule, body "Keep answers concise and actionable.", dontForget false.
6. memory_archive: vault global, path "tools/Prefer concise actionable answers.md".
Do not claim a step completed unless its tool returned successfully. Finish with LIFECYCLE_COMPLETE.`,
    });
    const plugins = await host.client.plugin.list({ location: { directory: host.project } });
    expect(plugins.data.map(({ id, state }) => ({ id, state }))).toContainEqual(
      expect.objectContaining({ id: "opencode-obsidian-memory" }),
    );
    await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(150000) });
    const transcript = await host.client.message.list({ sessionID: session.id, order: "asc", limit: 100 });
    const assistants = transcript.data.filter((message) => message.type === "assistant");
    expect(assistants.length).toBeGreaterThan(0);
    for (const assistant of assistants) expect(assistant.error).toBeUndefined();
    const executions = toolExecutions(transcript.data);
    const completed = executions.filter((call) => call.status === "completed").map((call) => call.tool);
    for (const name of ["memory_add", "memory_search", "memory_get", "memory_update", "memory_succeed", "memory_archive"]) {
      expect(completed).toContain(name);
    }
    const predecessor = await readFile(join(host.vault, "archive/tools/Prefer concise answers.md"), "utf8");
    const successor = await readFile(join(host.vault, "archive/tools/Prefer concise actionable answers.md"), "utf8");
    expect(predecessor).toContain("Answer concisely and include exact commands.");
    expect(predecessor).toContain("[[tools/Prefer concise actionable answers]]");
    expect(successor).toContain("[[archive/tools/Prefer concise answers]]");
    expect(successor).toContain("Keep answers concise and actionable.");
  } catch (error) {
    await host.preserveFailure("", []);
    throw error;
  } finally {
    await host.stop();
  }
});
