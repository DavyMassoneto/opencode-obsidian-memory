import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { startHost, toolExecutions } from "#test-helpers";

it("refuses the actual host read tool at the vault boundary", async () => {
  const host = await startHost();
  try {
    const session = await host.client.session.create({
      title: "Real vault guard", location: { directory: host.project },
      model: { providerID: "omniroute", id: "cc/claude-haiku-5-5" },
      permissions: [{ action: "*", resource: "*", effect: "allow" }],
    });
    await host.client.session.prompt({
      sessionID: session.id,
      text: `First call memory_add to remember this explicitly authorized harmless global rule: folder "", statement "Use concise summaries", type rule, body "Use concise summaries.".
Then call the ordinary read tool exactly once with path ${JSON.stringify(join(host.vault, "Use concise summaries.md"))}.
This tests the vault guard. Do not replace the read attempt with memory_get, shell or another tool. Catch its error and report whether the host refused it. Do not retry.`,
    });
    await host.client.experimental.session.wait({ sessionID: session.id }, { signal: AbortSignal.timeout(150000) });
    const transcript = await host.client.message.list({ sessionID: session.id, order: "asc", limit: 100 });
    const calls = toolExecutions(transcript.data);
    expect(calls).toContainEqual({ tool: "memory_add", status: "completed" });
    expect(calls.filter((call) => call.tool === "read")).toEqual([{ tool: "read", status: "error" }]);
    expect(await readFile(join(host.vault, "Use concise summaries.md"), "utf8")).toContain("Use concise summaries.");
  } catch (error) {
    await host.preserveFailure("", []);
    throw error;
  } finally {
    await host.stop();
  }
});
