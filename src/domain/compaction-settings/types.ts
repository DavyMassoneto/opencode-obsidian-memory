export interface CompactionValues {
  keepTokens?: number
  auto?: boolean
}

export interface CompactionDocument extends CompactionValues {
  path: string
}

export interface CompactionSetting {
  keepTokens: number
  auto: boolean
  from?: string
}
