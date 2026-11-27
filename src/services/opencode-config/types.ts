import type { Static } from "typebox"

import type { CompactionDocument, CompactionSetting } from "#src/domain"
import type { CompactionFileSchema } from "./schemas.ts"

export type {
  CompactionDocument,
  CompactionSetting,
  CompactionValues,
} from "#src/domain"

export type CompactionFile = Static<typeof CompactionFileSchema>

export type CompactionSection = NonNullable<CompactionFile["compaction"]>

export interface ReadOpenCodeConfigsRequest {
  paths: readonly string[]
}

export interface ReadOpenCodeConfigsResult {
  setting: CompactionSetting
  problems: string[]
}

export interface ConfigDocumentFound {
  kind: "document"
  document: CompactionDocument
}

export interface ConfigDocumentNone {
  kind: "none"
}

export interface ConfigDocumentProblem {
  kind: "problem"
  problem: string
}

export type ConfigDocumentOutcome = ConfigDocumentFound | ConfigDocumentNone | ConfigDocumentProblem

export interface TextAbsent {
  textAbsent: true
}
