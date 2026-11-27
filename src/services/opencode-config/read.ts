import { readFile } from "node:fs/promises"

import { Value } from "typebox/value"

import { type CompactionDocument, mergeCompactionSettings } from "#src/domain"
import { stripJsonc } from "./jsonc.ts"
import { CompactionFileSchema } from "./schemas.ts"
import type {
  CompactionFile,
  CompactionSection,
  ConfigDocumentOutcome,
  ReadOpenCodeConfigsRequest,
  ReadOpenCodeConfigsResult,
  TextAbsent,
} from "./types.ts"

export async function readOpenCodeConfigs(request: ReadOpenCodeConfigsRequest): Promise<ReadOpenCodeConfigsResult> {
  const documents: CompactionDocument[] = []
  const problems: string[] = []
  for (const path of request.paths) {
    const outcome = await documentAt(path)
    if (outcome.kind === "document") documents.push(outcome.document)
    if (outcome.kind === "problem") problems.push(`${path}: ${outcome.problem}`)
  }
  return { setting: mergeCompactionSettings(documents), problems }
}

async function documentAt(path: string): Promise<ConfigDocumentOutcome> {
  const text = await readText(path)
  if (typeof text !== "string") return { kind: "none" }
  const file = decode(text)
  if (typeof file === "string") return { kind: "problem", problem: file }
  return compactionOf(path, file)
}

async function readText(path: string): Promise<string | TextAbsent> {
  try {
    return await readFile(path, "utf8")
  } catch (error) {
    if (!(error instanceof Error)) throw error
    if (isMissingFile(error)) return { textAbsent: true }
    throw error
  }
}

function decode(text: string): CompactionFile | string {
  try {
    return Value.Parse(CompactionFileSchema, JSON.parse(stripJsonc(text)))
  } catch (error) {
    if (!(error instanceof Error)) throw error
    return error.message.slice(0, 300)
  }
}

function compactionOf(path: string, file: CompactionFile): ConfigDocumentOutcome {
  const compaction = file.compaction
  if (!compaction) return { kind: "none" }
  const document: CompactionDocument = { path }
  const tokens = tokensOf(compaction)
  if (typeof tokens === "number") document.keepTokens = tokens
  const auto = autoOf(compaction)
  if (typeof auto === "boolean") document.auto = auto
  return { kind: "document", document }
}

function tokensOf(compaction: CompactionSection): number | undefined {
  const keep = compaction.keep
  if (!keep) return undefined
  if (typeof keep.tokens === "number") return keep.tokens
  return undefined
}

function autoOf(compaction: CompactionSection): boolean | undefined {
  if (typeof compaction.auto === "boolean") return compaction.auto
  return undefined
}

function isMissingFile(error: Error): boolean {
  if (!("code" in error)) return false
  return error.code === "ENOENT"
}
