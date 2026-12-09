import { z } from "zod";

const probability = z.number().finite().min(0).max(1);
const layaResponse = z.object({
  answers: z.object({ memory: z.object({ type: z.literal("noul"), noul: probability }) }),
});

export function readStructuredOutput(payload: string): unknown {
  const trimmed = payload.trim();
  const fenced = /^```(?:json)?[ \t]*\r?\n([\s\S]*)\r?\n```$/u.exec(trimmed);
  if (trimmed.startsWith("```") && !fenced) {
    throw new Error("Invalid structured output: expected one complete JSON fence without surrounding content");
  }
  try {
    return JSON.parse(fenced?.[1] ?? trimmed);
  } catch (error) {
    throw new Error("Invalid structured output: expected valid JSON without prose or trailing content", { cause: error });
  }
}

export function readProbability(value: unknown): number {
  return probability.parse(value);
}

export function readLayaProbability(payload: string): number {
  return layaResponse.parse(readStructuredOutput(payload)).answers.memory.noul;
}
