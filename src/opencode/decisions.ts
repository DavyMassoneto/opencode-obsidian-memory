import type { Plugin } from "@opencode/plugin";
import type { PredicateTransport } from "../usecases/recall.ts";

export function jevTransport(generate: Pick<Plugin.Context["experimental"]["generate"], "decisions">, signal: AbortSignal): PredicateTransport {
  return async ({ model, state, instructions }) => {
    const result = await generate.decisions({
      model: { providerID: "typesafe", id: model },
      input: [{ type: "text", text: state }],
      questions: [{ type: "predicate", name: "memory", instructions }],
    }, { signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]) });
    const answer = result.answers.find((entry) => entry.name === "memory");
    if (answer?.type !== "predicate") throw new Error("Jev did not return the requested memory predicate");
    return answer.probability;
  };
}
