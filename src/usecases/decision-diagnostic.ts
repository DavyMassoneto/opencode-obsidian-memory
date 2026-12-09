import type { Config } from "../services/config.ts";
import { DecisionModel } from "../services/decisions.ts";
import type { AvailableModel } from "./doctor.ts";

export async function diagnoseDecision(decision: Config["decisionModel"], models: readonly AvailableModel[]): Promise<string[]> {
  const lines = [`Decision model: ${decision.provider}/${decision.model}`];
  if (decision.provider === "typesafe") {
    const available = models.some((entry) => entry.kind === "decision" && entry.provider === decision.provider && entry.id === decision.model);
    lines.push(`Decision catalog: ${available ? "available" : "unavailable; model or active provider/key missing"}`);
  } else {
    try {
      const probability = await new DecisionModel(decision).gate("Which project conventions did I previously ask you to remember?");
      lines.push(`Laya endpoint: ${decision.endpoint} — live probability: ${probability}`);
    } catch {
      lines.push(`Laya endpoint: ${decision.endpoint} — live diagnostic failed; no alternate model used`);
    }
  }
  lines.push(`Gate cutoff: ${decision.gateThreshold ?? (decision.provider === "typesafe" ? "0.5 (default)" : "missing")}`);
  lines.push(`Relevance cutoff: ${decision.relevanceThreshold ?? (decision.provider === "typesafe" ? "0.5 (default)" : "missing")}`);
  return lines;
}
