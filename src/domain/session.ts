import { z } from "zod";
import { observationDraftSchema, receiptSchema, sourceSchema } from "./conversation.ts";
import { consolidationPlanSchema } from "./consolidation.ts";

export const sessionMemorySchema = z.strictObject({
  sources: z.array(sourceSchema),
  receipts: z.array(receiptSchema),
  recoveries: z.array(receiptSchema).default([]),
  observations: z.array(z.strictObject({
    id: z.string().regex(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/),
    created: z.iso.datetime(),
    draft: observationDraftSchema,
  })),
  consumed: z.array(z.string()),
  journey: z.string(),
  checkpoint: z.string().optional(),
  checkpointObservationIDs: z.array(z.string()).default([]),
  checkpointConsolidationIDs: z.array(z.string()).default([]),
  initialContext: z.string().optional(),
  setupNoticeShown: z.boolean().default(false),
  loaded: z.array(z.string()).default([]),
  recalls: z.array(z.strictObject({ messageID: z.string(), text: z.string(), notice: z.string().optional() })).default([]),
  pendingConsolidation: consolidationPlanSchema.optional(),
  consolidations: z.array(z.strictObject({
    id: z.string(), created: z.iso.datetime(), observationIDs: z.array(z.string()),
    notes: z.array(z.strictObject({ vault: z.enum(["global", "project"]), path: z.string(), id: z.string(), root: z.string().optional() })),
    journey: z.string(),
  })).default([]),
});

export type SessionMemoryState = z.infer<typeof sessionMemorySchema>;

export function emptySessionMemory(): SessionMemoryState {
  return { sources: [], receipts: [], recoveries: [], observations: [], consumed: [], journey: "", consolidations: [], loaded: [], recalls: [], setupNoticeShown: false, checkpointObservationIDs: [], checkpointConsolidationIDs: [] };
}
