import type { ObservationRuntime } from "#src/opencode/observation"

export interface StartedCycle {
  observation: ObservationRuntime
  stop(): Promise<void>
}
