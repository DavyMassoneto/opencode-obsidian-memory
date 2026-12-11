import type { SessionMessageInfo } from "@opencode/client";
import { z } from "zod";
import { textHash, type ConversationSource } from "../usecases/session-memory.ts";

const fileInput = z.object({
  path: z.string().optional(), filePath: z.string().optional(), command: z.string().optional(),
  workdir: z.string().optional(), content: z.string().optional(), code: z.string().optional(), patch: z.string().optional(),
});

const legacyNotices = new Set([
  "Memory is compacting the session: the context reached its limit.",
  "Memory compacted the session.",
  "Warning: Memory had no observations for the start of this session yet, so OpenCode compacted it on its own.",
  "Warning: Memory built the summary for a different part of the session than OpenCode kept, so the summary may not match the messages that stayed.",
  "No memory vault is configured yet. Run /memory-setup to choose the global vault.",
]);

export function isMemoryNotice(message: SessionMessageInfo): boolean {
  return message.type === "synthetic" && (z.object({ obsidianMemoryNotice: z.literal(true) }).safeParse(message.metadata).success ||
    (message.metadata === undefined && legacyNotices.has(message.text)));
}

export function storedSources(messages: readonly SessionMessageInfo[]): ConversationSource[] {
  const sources: ConversationSource[] = [];
  for (const message of messages) {
    if (isMemoryNotice(message)) continue;
    if (message.type === "user" || message.type === "system" || message.type === "synthetic" || message.type === "skill") {
      sources.push({
        id: message.id, role: message.type === "system" ? "system" : "user",
        origin: message.type === "synthetic" ? "synthetic" : message.type === "skill" ? "attachment" : "original",
        text: message.text,
      });
      if (message.type === "user") {
        for (const [index, file] of (message.files ?? []).entries()) {
          const textual = file.mime.startsWith("text/") || ["application/json", "application/yaml", "application/x-yaml"].includes(file.mime);
          const text = textual ? new TextDecoder("utf-8", { fatal: true }).decode(Buffer.from(z.base64().parse(file.data), "base64"))
            : `[non-text attachment: ${file.name ?? file.mime}; ${file.mime}]`;
          sources.push({ id: `${message.id}:file:${index}`, role: "tool", origin: "attachment", text: `[${file.name ?? file.mime}]\n${text}` });
        }
      }
    } else if (message.type === "shell") {
      const text = `[shell ${message.status}]\n${message.command}\n${message.output?.output ?? ""}${message.output?.truncated ? "\n[host shell output was truncated]" : ""}`;
      sources.push({ id: `${message.id}:${textHash(text)}`, role: "tool", origin: "original", text });
    } else if (message.type === "assistant" && message.time.completed !== undefined) {
      for (const [index, part] of message.content.entries()) {
        if (part.type === "text" || part.type === "reasoning") {
          sources.push({ id: `${message.id}:${part.type}:${index}`, role: "assistant", origin: "original", text: part.text });
        } else if (part.state.status === "completed" || part.state.status === "error") {
          const input = fileInput.safeParse(part.state.input);
          const text = [
            `[tool ${part.name}; ${part.state.status}]`,
            input.success ? JSON.stringify(input.data) : "[tool input is not a file/shell input shape]",
            ...(part.state.content ?? []).map((content) => content.type === "text" ? content.text : `[tool file: ${content.name ?? content.uri}; ${content.mime}]`),
            ...(part.state.status === "error" ? [part.state.error.message] : []),
          ].join("\n");
          sources.push({
            id: `${message.id}:tool:${part.id}:${textHash(text)}`, role: "tool",
            origin: ["read", "write", "edit", "patch", "execute"].includes(part.name) ? "attachment" : "original", text,
          });
        }
      }
    }
  }
  return sources.filter((source) => source.text.trim());
}

export function systemSources(parts: readonly { type: "text"; text: string }[]): ConversationSource[] {
  return parts.map((part, index) => ({
    id: `system:${index}:${textHash(part.text)}`, role: "system", origin: "original", text: part.text,
  }));
}

export function snapshotMessages(messages: readonly SessionMessageInfo[], ids: readonly string[]): readonly SessionMessageInfo[] {
  if (!ids.length) throw new Error("Compaction snapshot has no original message boundary");
  const boundary = messages.findLastIndex((message) => ids.includes(message.id) ||
    (message.type === "assistant" && message.content.some((part) => part.type === "tool" && ids.includes(part.id))));
  if (boundary < 0) throw new Error("Compaction snapshot boundary was not found in original history");
  return messages.slice(0, boundary + 1);
}
