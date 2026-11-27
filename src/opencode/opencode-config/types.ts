export interface OpenCodeConfigFilesRequest {
  globalFolder: string
  explicitFile?: string
  folders: readonly string[]
}
