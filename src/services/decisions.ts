import type { Config } from "../domain/config.ts";
import { gateInstructions, relevanceInstructions } from "../domain/recall.ts";
import { readLayaProbability, readProbability } from "../domain/structured-output.ts";

export { recallCutoffs, selectRecall, projectRecall } from "../domain/recall.ts";
export type { RecallCandidate } from "../domain/recall.ts";

export type PredicateRequest = { model: string; state: string; instructions: string };
export type PredicateTransport = (request: PredicateRequest) => Promise<number>;

export class DecisionModel {
  constructor(readonly config: Config["decisionModel"], readonly jev?: PredicateTransport, readonly signal?: AbortSignal) {}

  async gate(message: string): Promise<number> {
    return this.predicate(message, gateInstructions, true);
  }

  async relevance(message: string, memory: string): Promise<number> {
    return this.predicate(JSON.stringify({ message, memory }), relevanceInstructions, false);
  }

  private async predicate(state: string, instructions: string, gate: boolean): Promise<number> {
    if (this.config.provider === "typesafe") {
      if (!this.jev) throw new Error("The configured Jev decision transport is unavailable");
      return readProbability(await this.jev({ model: this.config.model, state, instructions }));
    }
    const signal = this.signal ? AbortSignal.any([this.signal, AbortSignal.timeout(60000)]) : AbortSignal.timeout(60000);
    const response = await fetch(this.config.endpoint, {
      method: "POST", headers: { "content-type": "application/json" }, signal,
      body: JSON.stringify({
        model: this.config.model, state, max_len: this.config.maxTokens, head_max_len: this.config.headMaxTokens,
        questions: { memory: {
          type: "noul", instructions,
          criteria: gate ? { true: "Stored memory is needed", false: "Stored memory is not needed" } :
            { true: "The memory helps answer the message", false: "The memory does not help answer the message" },
          ...(gate ? { labels: { true: "A", false: "B" } } : {}),
        } },
      }),
    });
    if (!response.ok) throw new Error(`Laya decision request failed with HTTP ${response.status}`);
    return readLayaProbability(await response.text());
  }
}
