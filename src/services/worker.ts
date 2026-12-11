import type { Config } from "../domain/config.ts";

export type WorkerOptions = {
  task: "observe" | "consolidate" | "import" | "check origins";
  model: Config["observer"]["model"];
  thinking: Config["observer"]["thinking"];
};

export interface TextWorker {
  generate(system: string, prompt: string): Promise<string>;
  close(): Promise<void>;
}

export type WorkerFactory = (options: WorkerOptions) => Promise<TextWorker>;

export async function validatedResponse(worker: TextWorker, instructions: string, prompt: string, validate: (payload: string) => void): Promise<string> {
  const response = await worker.generate(instructions, prompt);
  let problem: string;
  try {
    validate(response);
    return response;
  } catch (error) {
    problem = error instanceof Error ? error.message : "The response failed validation";
  }
  const corrected = await worker.generate(instructions, JSON.stringify({
    originalRequest: prompt, invalidResponse: response, validationError: problem,
    correction: "Correct the invalid response against the original request and these validation errors. Return only the required JSON. Preserve the original evidence and identifiers; do not invent facts or change the request.",
  }));
  validate(corrected);
  return corrected;
}
