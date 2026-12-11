import { expect, it } from "vitest";
import { promptAndProcess, startHost } from "#test-helpers";

it("never creates a visible conversation while observing and consolidating", async () => {
  const host = await startHost();
  const sighted = new Set<string>();
  let polling = true;
  const watcher = (async () => {
    while (polling) {
      const listed = await host.client.session.list();
      for (const entry of listed.data) if (entry.title?.startsWith("obsidian-memory:")) sighted.add(`${entry.title} (${entry.id})`);
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  })();
  try {
    const snapshot = await host.configuration.read();
    if (!snapshot.config) throw new Error("Expected memory configuration");
    await host.configuration.publish({
      ...snapshot.config,
      observer: { ...snapshot.config.observer, chunkTokens: 512, concurrency: 2 },
      consolidator: { ...snapshot.config.consolidator, atPoolTokens: 1, poolTargetTokens: 1 },
    }, snapshot.revision);
    const session = await host.client.session.create({
      title: "Helper conversations must stay invisible", location: { directory: host.project },
      model: { providerID: "omniroute", id: "cc/claude-haiku-5-5" },
    });
    const phases = await promptAndProcess(
      host.client,
      session.id,
      "My durable preference is that every release must keep a signed changelog. Record that preference through your background memory processing, not through tools in this answer. Answer ACK only; do not call any tool.",
    );
    expect(phases).toContain("observing");
    expect(phases).toContain("consolidating");
    expect([...sighted]).toEqual([]);
  } finally {
    polling = false;
    await watcher;
    await host.stop();
  }
});
