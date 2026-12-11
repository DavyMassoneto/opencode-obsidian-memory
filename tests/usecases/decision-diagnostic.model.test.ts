import { afterEach, expect, it } from "vitest";
import { cleanDisk, startLaya } from "#test-helpers";
import { diagnoseDecision } from "../../src/usecases/decision-diagnostic.ts";

afterEach(cleanDisk);

it("reports an actual Laya inference independently of missing recall cutoffs", async () => {
  const server = await startLaya();
  try {
    const lines = await diagnoseDecision({
      provider: "laya", endpoint: server.endpoint, model: "multilingual", maxTokens: 8192, headMaxTokens: 192,
    }, []);
    expect(lines.join("\n")).toContain("live probability:");
    expect(lines.join("\n")).toContain("Gate cutoff: missing");
    expect(lines.join("\n")).toContain("Relevance cutoff: missing");
    expect(lines.join("\n")).not.toContain("failed");
  } finally {
    await server.stop();
  }
});
