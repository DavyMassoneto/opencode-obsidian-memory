import { hostPathPlatform } from "#src/opencode"
import type { PathPlatform } from "#src/usecases"

export function testPlatform(): PathPlatform {
  return hostPathPlatform(process.platform)
}
