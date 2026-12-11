import { parse, stringify } from "yaml";
import { z } from "zod";

export const noteType = z.enum([
  "rule", "procedure", "constraint", "fact", "issue", "question",
  "decision", "lesson", "goal", "risk", "idea", "reference",
]);

const date = z.iso.date();
const wikilink = z.string().regex(/^\[\[[^\]\r\n]+\]\]$/);

export const metadataSchema = z.strictObject({
  id: z.string().regex(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/),
  type: noteType,
  created: date,
  updated: date,
  dontForget: z.literal(true).optional(),
  archived: date.optional(),
  replaces: wikilink.optional(),
  replacedBy: wikilink.optional(),
});

export type Metadata = z.infer<typeof metadataSchema>;
export type Note = { metadata: Metadata; body: string };

export class MissingFrontmatter extends Error {
  constructor() {
    super("Note requires YAML frontmatter");
  }
}

export function validateContent(body: string, statement: string | undefined, limits: { maxBodyChars: number; maxStatementChars: number }): void {
  if (!body.trim()) throw new Error("Note body must not be blank");
  if (body.length > limits.maxBodyChars) throw new Error("Note body exceeds limits.maxBodyChars");
  if (statement !== undefined && statement.length > limits.maxStatementChars) {
    throw new Error("Note statement exceeds limits.maxStatementChars");
  }
}

export function readNote(markdown: string): Note {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/.exec(markdown);
  if (!match) throw new MissingFrontmatter();
  return {
    metadata: metadataSchema.parse(parse(match[1] ?? "")),
    body: (match[2] ?? "").replace(/^\r?\n/, "").replace(/\r?\n$/, ""),
  };
}

export function writeNote(note: Note): string {
  return `---\n${stringify(metadataSchema.parse(note.metadata))}---\n\n${note.body}\n`;
}

export function notePath(folder: string, statement: string): string {
  validateSegment(statement);
  if (statement.toLowerCase() === "index") throw new Error("Reserved asset filename: index.md");
  const folders = folder ? folder.split("/") : [];
  for (const segment of folders) validateSegment(segment);
  if (folders.some((segment) => ["archive", "_templates"].includes(segment.toLowerCase()))) {
    throw new Error("Reserved memory folder");
  }
  return `${folder ? `${folder}/` : ""}${statement}.md`;
}

function validateSegment(segment: string): void {
  if (
    !segment.trim() || segment !== segment.trim() ||
    /[<>:"/\\|?*\u0000-\u001f]/u.test(segment) ||
    /[. ]$/.test(segment) ||
    /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(segment)
  ) throw new Error("Unsafe note path segment");
}
