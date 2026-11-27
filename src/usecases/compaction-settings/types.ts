import type { CompactionSetting } from "#src/services"

export type { CompactionSetting } from "#src/services"

export interface CompactionSettingsRequest {
  paths: readonly string[]
}

export interface CompactionResolution {
  setting: CompactionSetting
  problems: string[]
}
