import { Rpc } from "@opencode/plugin"

import { memoryUiDefinition } from "./contract.ts"

export function memoryUiRpc(): Rpc.PortableDefinition {
  return Rpc.define(memoryUiDefinition())
}
