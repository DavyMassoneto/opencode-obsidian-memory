import { Rpc } from "@opencode/plugin/rpc";
import { z } from "zod";

export const InferenceSafety = Rpc.define({
  id: "memory-test-no-inference-policy",
  methods: {
    stats: {
      input: z.strictObject({}),
      output: z.strictObject({
        context: z.number().int(), generation: z.number().int(), request: z.number().int(), noticeMessages: z.number().int(),
        currentRecallChars: z.number().int(), historicalRecalls: z.array(z.string()), contextTexts: z.array(z.string()),
      }),
    },
  },
  events: {},
});
