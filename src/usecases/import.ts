import { join } from "node:path";
import { Configuration, containingProject } from "../services/config.ts";
import { ImportSource, conversationPages, importedSource, importDrafts, importInstructions, verifyImportPage, type ConversationPage, type ImportedFile } from "../services/import-source.ts";
import { notePath } from "../services/vault.ts";
import { Tokens } from "../services/tokens.ts";
import { validatedResponse, type WorkerFactory } from "../services/worker.ts";
import { MemoryNotes } from "./notes.ts";

export type ImportBatch = { file: ImportedFile; page: ConversationPage; configurationRevision: string | undefined };

export class MemoryImport {
  constructor(readonly configuration: Configuration, readonly directory: string) {}

  async run(factory: WorkerFactory): Promise<number> {
    const snapshot = await this.configuration.read();
    if (!snapshot.config) throw new Error("Run /memory-setup first");
    const config = snapshot.config;
    const project = containingProject(snapshot.config, this.directory, this.configuration.platform);
    const files = await new ImportSource(join(project?.folder ?? this.directory, ".memory")).read();
    if (!files.some((file) => file.text.trim())) return 0;
    const tokens = new Tokens();
    const batches = files.flatMap((file) => tokens.pages([importedSource(file.path, file.text)], snapshot.config.observer.chunkTokens)
      .map((page) => ({ file, page, configurationRevision: snapshot.revision })));
    const worker = await factory({ task: "import", ...snapshot.config.consolidator });
    let saved = 0;
    try {
      for (const batch of batches) {
        const page = batch.page;
        const payload = await validatedResponse(worker, importInstructions, JSON.stringify({
          limits: snapshot.config.limits, projectRegistered: project !== undefined,
          source: { id: page.messageID, role: page.source.role, origin: page.source.origin, from: page.from, to: page.to, hash: page.pageHash },
          text: page.text,
        }), (response) => { importDrafts(response, page, config.limits, project !== undefined); });
        saved += (await this.publish(batch, payload)).length;
      }
    } finally {
      await worker.close();
    }
    return saved;
  }

  async prepare(pageChars: number): Promise<ImportBatch[]> {
    const snapshot = await this.configuration.read();
    if (!snapshot.config) throw new Error("Run /memory-setup first");
    const project = containingProject(snapshot.config, this.directory, this.configuration.platform);
    const files = await new ImportSource(join(project?.folder ?? this.directory, ".memory")).read();
    return files.flatMap((file) => conversationPages([importedSource(file.path, file.text)], pageChars)
      .map((page) => ({ file, page, configurationRevision: snapshot.revision })));
  }

  async publish(batch: ImportBatch, payload: string) {
    const snapshot = await this.configuration.read();
    if (!snapshot.config || snapshot.revision !== batch.configurationRevision) throw new Error("Configuration changed during import");
    verifyImportPage(batch.file, batch.page);
    const project = containingProject(snapshot.config, this.directory, this.configuration.platform);
    const drafts = importDrafts(payload, batch.page, snapshot.config.limits, project !== undefined);
    const source = new ImportSource(join(project?.folder ?? this.directory, ".memory"));
    await source.verify(batch.file);
    const notes = new MemoryNotes(this.configuration, this.directory);
    for (const draft of drafts) {
      const { vault } = await notes.vault(draft.vault);
      await vault.assertVacant(notePath(draft.folder, draft.statement));
    }
    const saved = [];
    for (const { quote, ...draft } of drafts) {
      await source.verify(batch.file);
      saved.push(await notes.add(draft));
    }
    return saved;
  }
}
