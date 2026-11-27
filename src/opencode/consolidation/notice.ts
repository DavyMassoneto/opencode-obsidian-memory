import {
  CONSOLIDATION_FAILED,
  CONSOLIDATION_RETRY_NOTICE,
  CONSOLIDATION_SAVED,
  CONSOLIDATION_STARTED,
  CONSOLIDATOR_CORRECTING,
} from "./constants.ts"

export function consolidatorStartedNotice(observations: number, tokens: number, corrections: number): string {
  if (observations === 0 && corrections > 0) {
    return `${CONSOLIDATION_STARTED} ${CONSOLIDATOR_CORRECTING} ${corrections} earlier observation(s) that were not the user's.`
  }
  return `${CONSOLIDATION_STARTED} ${observations} observation(s), about ${tokens} tokens.`
}

export function consolidatedNotice(observations: number, changes: number): string {
  return `${CONSOLIDATION_SAVED} ${observations} observation(s), ${changes} change(s) to the vaults.`
}

export function consolidatorFailureNotice(problems: string[]): string {
  return `${CONSOLIDATION_FAILED} ${problems.join("; ")}. ${CONSOLIDATION_RETRY_NOTICE}`
}
