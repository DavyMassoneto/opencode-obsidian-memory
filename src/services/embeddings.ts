import { pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";
import { z } from "zod";

const vector = z.array(z.number().finite()).length(384);

export class LocalEmbeddings {
  private extractor: Promise<FeatureExtractionPipeline> | undefined;

  constructor(readonly cacheDirectory: string) {}

  async embed(text: string, kind: "query" | "passage"): Promise<number[]> {
    this.extractor ??= pipeline<"feature-extraction">("feature-extraction", "Xenova/multilingual-e5-small", {
      cache_dir: this.cacheDirectory, dtype: "q8", device: "cpu",
      session_options: { intraOpNumThreads: 2, interOpNumThreads: 1 },
    });
    const extractor = await this.extractor;
    const output = await extractor(`${kind}: ${text}`, { pooling: "mean", normalize: true });
    const values: unknown = output.tolist();
    return z.array(vector).length(1).parse(values)[0] ?? [];
  }

  async close(): Promise<void> {
    if (this.extractor) await (await this.extractor).dispose();
  }
}
