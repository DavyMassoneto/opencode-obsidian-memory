import { pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";
import { z } from "zod";
import { existsSync } from "node:fs";
import { link, mkdir, unlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";

const vector = z.array(z.number().finite()).length(384);

export class LocalEmbeddings {
  private extractor: Promise<FeatureExtractionPipeline> | undefined;

  constructor(readonly cacheDirectory: string) {}

  private async load(): Promise<FeatureExtractionPipeline> {
    const model = "Xenova/multilingual-e5-small";
    const file = "onnx/model_quantized.onnx";
    const destination = join(this.cacheDirectory, model, file);
    if (!existsSync(destination)) {
      const response = await fetch(`https://huggingface.co/${model}/resolve/main/${file}`, { signal: AbortSignal.timeout(60000) });
      if (!response.ok) throw new Error(`E5 model download failed with HTTP ${response.status}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      await mkdir(dirname(destination), { recursive: true });
      const temporary = `${destination}.${randomUUID()}.download`;
      await writeFile(temporary, bytes, { flag: "wx" });
      try {
        await link(temporary, destination);
      } catch (error) {
        if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
      } finally {
        await unlink(temporary);
      }
    }
    return pipeline<"feature-extraction">("feature-extraction", model, {
      cache_dir: this.cacheDirectory, dtype: "q8", device: "cpu",
      session_options: { intraOpNumThreads: 2, interOpNumThreads: 1 },
    });
  }

  async embed(text: string, kind: "query" | "passage"): Promise<number[]> {
    this.extractor ??= this.load();
    const extractor = await this.extractor;
    const output = await extractor(`${kind}: ${text}`, { pooling: "mean", normalize: true });
    const values: unknown = output.tolist();
    return z.array(vector).length(1).parse(values)[0] ?? [];
  }

  async close(): Promise<void> {
    if (this.extractor) await (await this.extractor).dispose();
  }
}
