import type { E2eCredentials } from "./e2e-credentials.ts"
import type { OpencodeServerOptions } from "./e2e-opencode-types.ts"

export function serverEnvironment(
  home: string,
  configDirectory: string,
  credentials: E2eCredentials,
  options: OpencodeServerOptions | undefined,
): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    OPENCODE_CONFIG_DIR: configDirectory,
    OPENCODE_DB: ":memory:",
    OMNIROUTE_URL: credentials.url,
    OMNIROUTE_API_KEY: credentials.apiKey,
    TYPESAFE_API_KEY: credentials.typesafeKey,
  }
  if (typeof options?.databasePath === "string") environment.OPENCODE_DB = options.databasePath
  if (options?.env) {
    for (const [name, value] of options.env) environment[name] = value
  }
  return environment
}
