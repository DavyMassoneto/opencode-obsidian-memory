import { z } from "zod";
import { metadataSchema } from "./note.ts";

const storedNote = z.strictObject({
  path: z.string(),
  note: z.strictObject({ metadata: metadataSchema, body: z.string() }),
  revision: z.string().regex(/^[a-f0-9]{64}$/),
});

export const replacementSchema = z.strictObject({
  request: z.string().regex(/^[a-f0-9]{64}$/),
  source: storedNote,
  archive: storedNote,
  successor: storedNote,
  stage: z.enum(["prepared", "archived", "published", "completed"]),
});

export type Replacement = z.infer<typeof replacementSchema>;
