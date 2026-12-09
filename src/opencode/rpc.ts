import { Rpc } from "@opencode/plugin/rpc";
import { z } from "zod";

const status = z.strictObject({
  sessionID: z.string(),
  phase: z.enum(["idle", "observing", "consolidating", "error"]),
  message: z.string(),
  sequence: z.number().int().nonnegative(),
});

export const MemoryEvents = Rpc.define({
  id: "opencode-obsidian-memory",
  methods: {
    acknowledge: {
      input: z.strictObject({ sessionID: z.string(), sequence: z.number().int().positive() }),
      output: z.strictObject({ accepted: z.boolean() }),
    },
    status: {
      input: z.strictObject({ sessionID: z.string() }),
      output: status,
    },
  },
  events: { status: { schema: status } },
});

export type MemoryStatus = z.infer<typeof status>;
