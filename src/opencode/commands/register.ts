import type { CommandDomain } from "@opencode/plugin/promise/command"
import type { Registration } from "@opencode/plugin/promise/registration"

import { memoryDoctorCommand } from "./doctor.ts"
import { memoryExportCommand } from "./export.ts"
import { memoryImportCommand } from "./import.ts"
import { memoryInitCommand } from "./init.ts"
import { memorySetupCommand } from "./setup.ts"
import type { CommandWiring } from "./types.ts"

export async function registerCommands(domain: CommandDomain, wiring: CommandWiring): Promise<Registration> {
  return domain.transform((editor) => {
    editor.add(memorySetupCommand(wiring))
    editor.add(memoryInitCommand(wiring))
    editor.add(memoryImportCommand(wiring))
    editor.add(memoryExportCommand(wiring))
    editor.add(memoryDoctorCommand(wiring))
  })
}
