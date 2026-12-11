import { z } from "zod";
import { metadataSchema, notePath, noteType, validateContent } from "./note.ts";
import { readStructuredOutput } from "./structured-output.ts";

export const consolidationPlanSchema = z.strictObject({
  id: z.string(),
  created: z.iso.datetime(),
  configurationRevision: z.string(),
  observationIDs: z.array(z.string()),
  notes: z.array(z.strictObject({
    vault: z.enum(["global", "project"]), root: z.string(), path: z.string(),
    note: z.strictObject({ metadata: metadataSchema, body: z.string() }),
    publication: z.strictObject({ revision: z.string() }).optional(),
  })),
  journey: z.string(),
  reconciliation: z.strictObject({ configurationRevision: z.string(), problems: z.array(z.string()) }).optional(),
});

export function consolidationDraft(payload: string, selected: readonly string[], limits: { maxBodyChars: number; maxStatementChars: number }, hasProject: boolean) {
  const value = readStructuredOutput(payload);
  const result = z.strictObject({
    journey: z.string(),
    notes: z.array(z.strictObject({
      vault: z.enum(["global", "project"]), folder: z.string(), statement: z.string(),
      type: noteType, body: z.string(), dontForget: z.boolean().optional(),
      observationIDs: z.array(z.string()).min(1),
    })),
    discarded: z.array(z.strictObject({ id: z.string(), reason: z.string().trim().min(1) })),
  }).parse(value);
  if (!selected.length || new Set(selected).size !== selected.length) throw new Error("Consolidation selection must contain unique observation IDs");
  const accounted = new Set<string>();
  const paths = new Set<string>();
  for (const note of result.notes) {
    validateContent(note.body, note.statement, limits);
    let path: string;
    try {
      path = JSON.stringify([note.vault, notePath(note.folder, note.statement)]);
    } catch (error) {
      throw new Error(`Invalid note path ${JSON.stringify({ folder: note.folder, statement: note.statement })}: use portable filename segments without a trailing dot or space, reserved device names, or <>:"/\\|?* characters.`, { cause: error });
    }
    if (paths.has(path)) throw new Error("Duplicate consolidation note path");
    paths.add(path);
    if (note.vault === "project" && !hasProject) throw new Error("No project vault for consolidation");
    for (const id of note.observationIDs) {
      if (!selected.includes(id)) throw new Error("Consolidation support is outside the selected observations");
      accounted.add(id);
    }
  }
  for (const discarded of result.discarded) {
    if (!selected.includes(discarded.id) || accounted.has(discarded.id)) throw new Error("Invalid discarded observation support");
    accounted.add(discarded.id);
  }
  if (selected.some((id) => !accounted.has(id))) throw new Error("Consolidation must account for every selected observation");
  return result;
}

export const consolidationInstructions = [
  "Distill the selected dated observations into durable English memory notes without asking the user.",
  "Return only JSON without Markdown fences: journey is a string, notes and discarded are arrays. Notes have vault (global or project), folder, statement, type, body, and observationIDs containing only supplied IDs. dontForget is an optional boolean (true or false), never a string.",
  `Allowed types: ${noteType.options.join(", ")}.`,
  'The statement is a filename stem, not a sentence: no trailing dot or space. Folder segments and statements must be portable filenames without <>:"/\\|?*, control characters or reserved Windows device names. Folder may be empty or contain slash-separated safe segments; statement cannot contain slashes.',
  "Every selected observation must support a saved note or appear once in discarded as {id,reason}. Discard uncertain, transient and redundant material instead of inventing facts.",
  "Preserve exact commands, paths, constraints and original user quotations. Assistant proposals, tool output and attachments are not user authorization.",
  "Keep the important chronological journey within the supplied journey token budget; preserve relevant earlier journey facts. Respect note character limits.",
  "Use project for repository-specific knowledge and global for personal cross-project knowledge. Do not overwrite existing note paths or use tools.",
].join("\n");
