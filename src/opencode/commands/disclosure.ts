import type { SetupDisclosure } from "#src/usecases"
import { CHAT_MODELS_DISCLOSURE, DISCLOSURE_TITLE, JEV_DISCLOSURE, REMOTE_EMBEDDINGS_DISCLOSURE } from "./constants.ts"

export function disclosureText(disclosures: readonly SetupDisclosure[]): string {
  return [DISCLOSURE_TITLE, ...disclosures.map(disclosureLine)].join("\n")
}

function disclosureLine(disclosure: SetupDisclosure): string {
  if (disclosure === "chat-models") return CHAT_MODELS_DISCLOSURE
  if (disclosure === "jev") return JEV_DISCLOSURE
  return REMOTE_EMBEDDINGS_DISCLOSURE
}
