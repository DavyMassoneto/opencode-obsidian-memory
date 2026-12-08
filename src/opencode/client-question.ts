import { z } from "zod";

const questionSchema = z.object({
  id: z.string(),
  sessionID: z.string(),
  title: z.string(),
  metadata: z.object({ owner: z.literal("opencode-obsidian-memory") }),
  fields: z.tuple([z.object({
    key: z.literal("value"), type: z.literal("string"),
    description: z.string().optional(), default: z.string().optional(),
    custom: z.boolean().optional(),
    options: z.array(z.object({ value: z.string(), label: z.string(), description: z.string().optional() })).optional(),
  })]),
});

export function clientQuestion(value: unknown) {
  const parsed = questionSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}
