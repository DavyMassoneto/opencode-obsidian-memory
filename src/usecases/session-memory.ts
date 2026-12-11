import { Clock } from "../services/clock.ts";
import {
  SessionLedger, parseObservationDrafts, renderContinuation, renderObservation, checkpointTokenBudget, sourceFingerprint, textHash, uncoveredPages,
  type ConversationPage, type ConversationSource,
} from "../services/sessions.ts";
import { Tokens } from "../services/tokens.ts";
export { textHash, type ConversationSource } from "../services/sessions.ts";

export class SessionMemory {
  constructor(readonly ledger: SessionLedger, readonly sessionID: string, readonly clock = new Clock()) {}

  capture(sources: readonly ConversationSource[]): void {
    const snapshot = this.ledger.read(this.sessionID);
    const merged = [...snapshot.state.sources];
    for (const source of sources) {
      const previous = merged.find((entry) => entry.id === source.id);
      if (previous && sourceFingerprint(previous) !== sourceFingerprint(source)) throw new Error("Conversation source changed under its original ID");
      if (!previous) merged.push(source);
    }
    this.ledger.save(this.sessionID, snapshot.revision, { ...snapshot.state, sources: merged });
  }

  recordPage(page: ConversationPage, payload: string): void {
    const snapshot = this.ledger.read(this.sessionID);
    const source = snapshot.state.sources.find((entry) => entry.id === page.messageID);
    if (
      !source || sourceFingerprint(source) !== page.sourceHash ||
      textHash(source.text.slice(page.from, page.to)) !== page.pageHash ||
      source.text.slice(page.from, page.to) !== page.text ||
      sourceFingerprint(source) !== sourceFingerprint(page.source)
    ) throw new Error("Observed page does not match the stored original source");
    const drafts = parseObservationDrafts(payload, [page]);
    const receipt = {
      messageID: page.messageID, sourceHash: page.sourceHash,
      from: page.from, to: page.to, pageHash: page.pageHash,
    };
    const alreadyRecorded = snapshot.state.receipts.some((entry) =>
      entry.messageID === receipt.messageID && entry.sourceHash === receipt.sourceHash &&
      entry.from === receipt.from && entry.to === receipt.to && entry.pageHash === receipt.pageHash);
    if (alreadyRecorded) return;
    this.ledger.save(this.sessionID, snapshot.revision, {
      ...snapshot.state,
      receipts: [...snapshot.state.receipts, receipt],
      observations: [
        ...snapshot.state.observations,
        ...drafts.map((draft) => ({ id: this.clock.id(), created: this.clock.instant(), draft })),
      ],
    });
  }

  checkpoint(memoryMap: string, sourceIDs?: readonly string[], inputWindow?: number): string {
    const snapshot = this.ledger.read(this.sessionID);
    const sources = sourceIDs ? sourceIDs.map((id) => {
      const source = snapshot.state.sources.find((entry) => entry.id === id);
      if (!source) throw new Error("Compaction snapshot source is missing");
      return source;
    }) : snapshot.state.sources;
    const observations = snapshot.state.observations.filter((entry) => !snapshot.state.checkpointObservationIDs.includes(entry.id) && (!sourceIDs ||
      (entry.draft.citations.length > 0 && entry.draft.citations.every((citation) => sourceIDs.includes(citation.messageID)))));
    const consolidations = snapshot.state.consolidations.filter((entry) => !snapshot.state.checkpointConsolidationIDs.includes(entry.id));
    const tokens = new Tokens();
    const checkpoint = renderContinuation(
      sources, [...snapshot.state.receipts, ...snapshot.state.recoveries],
      observations.map((entry) => entry.draft), memoryMap, { ...snapshot.state, consolidations },
      { tokens: checkpointTokenBudget(inputWindow), count: (text) => tokens.count(text) },
    );
    this.ledger.save(this.sessionID, snapshot.revision, {
      ...snapshot.state, checkpoint,
      checkpointObservationIDs: [...snapshot.state.checkpointObservationIDs, ...observations.filter((entry) => checkpoint.includes(renderObservation(entry.draft, sources))).map((entry) => entry.id)],
      checkpointConsolidationIDs: [...snapshot.state.checkpointConsolidationIDs, ...consolidations.filter((entry) => checkpoint.includes(`${entry.created}\n${entry.journey}\n`)).map((entry) => entry.id)],
    });
    return checkpoint;
  }

  recover(): void {
    const snapshot = this.ledger.read(this.sessionID);
    const pages = uncoveredPages(snapshot.state.sources, [...snapshot.state.receipts, ...snapshot.state.recoveries], 4000);
    const recoveries = pages.map((page) => ({
      messageID: page.messageID, sourceHash: page.sourceHash, from: page.from, to: page.to, pageHash: page.pageHash,
    }));
    if (recoveries.length) this.ledger.save(this.sessionID, snapshot.revision, {
      ...snapshot.state, recoveries: [...snapshot.state.recoveries, ...recoveries],
    });
  }

  consume(ids: readonly string[], journey: string): void {
    const snapshot = this.ledger.read(this.sessionID);
    if (uncoveredPages(snapshot.state.sources, snapshot.state.receipts, 4000).length) {
      throw new Error("Cannot consume observations with incomplete source coverage");
    }
    const available = snapshot.state.observations.map((observation) => observation.id);
    if (ids.some((id) => !available.includes(id) || snapshot.state.consumed.includes(id))) {
      throw new Error("Observation is missing or already consumed");
    }
    this.ledger.save(this.sessionID, snapshot.revision, {
      ...snapshot.state, consumed: [...snapshot.state.consumed, ...ids], journey,
    });
  }
}
