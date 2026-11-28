import type { Registration } from "@opencode/plugin/promise/registration"
import type { SessionGenerate } from "@opencode/plugin/promise/session"

import type { CompletionPort, CompletionRequest } from "#src/usecases"
import { HELPER_METADATA } from "./constants.ts"
import type {
  CompletionDomain,
  CompletionReply,
  CompletionTask,
  HelperCompletion,
  HelperCompletionRequest,
  SteeredRequest,
} from "./types.ts"

export function helperCompletion(domain: CompletionDomain): HelperCompletion {
  return { open: (request) => openCompletion(domain, request) }
}

async function openCompletion(domain: CompletionDomain, request: HelperCompletionRequest): Promise<CompletionTask> {
  const created = await domain.session.create({
    title: request.title,
    model: { providerID: request.model.provider, id: request.model.id },
    parentID: request.parentID,
    metadata: HELPER_METADATA,
  })
  const sessionID = created.id
  const steered: SteeredRequest = { system: "", thinking: undefined }
  const hook = await generateHook(domain, sessionID, steered)
  return {
    complete: queuedCompletion(domain, sessionID, steered),
    close: () => closeCompletion(domain, sessionID, hook),
  }
}

async function generateHook(
  domain: CompletionDomain,
  sessionID: string,
  steered: SteeredRequest,
): Promise<Registration> {
  try {
    return await domain.session.hook("generate", (input) => steer(input, sessionID, steered))
  } catch (error) {
    await domain.session.remove({ sessionID })
    throw error
  }
}

function steer(input: SessionGenerate, sessionID: string, steered: SteeredRequest): void {
  if (input.sessionID !== sessionID) return
  input.system = [{ type: "text", text: steered.system }]
  input.tools = {}
  const effort = effortOf(steered.thinking)
  if (typeof effort !== "string") return
  input.options.reasoningEffort = effort
  input.options.effort = effort
}

function effortOf(thinking: CompletionRequest["thinking"]): string | null {
  if (!thinking) return null
  if (thinking === "off") return "none"
  return thinking
}

function queuedCompletion(domain: CompletionDomain, sessionID: string, steered: SteeredRequest): CompletionPort {
  let queue: Promise<CompletionReply> = Promise.resolve({ status: "aborted" })
  return (request) => {
    const asked = queue.then(() => askModel(domain, sessionID, steered, request))
    queue = asked.then(passed, passed)
    return asked
  }
}

async function askModel(
  domain: CompletionDomain,
  sessionID: string,
  steered: SteeredRequest,
  request: CompletionRequest,
): Promise<CompletionReply> {
  if (request.signal.aborted) return { status: "aborted" }
  steered.system = request.system
  steered.thinking = request.thinking
  try {
    const generated = await domain.session.generate({ sessionID, prompt: request.data })
    if (request.signal.aborted) return { status: "aborted" }
    if (generated.text.trim().length === 0) return { status: "empty" }
    return { status: "completed", text: generated.text }
  } catch (error) {
    if (!(error instanceof Error)) throw error
    return { status: "error", error: error.message.slice(0, 300) }
  }
}

async function closeCompletion(domain: CompletionDomain, sessionID: string, hook: Registration): Promise<void> {
  try {
    await hook.dispose()
  } finally {
    await domain.session.remove({ sessionID })
  }
}

function passed(reply: CompletionReply): CompletionReply {
  return reply
}
