import { getEncoding } from "js-tiktoken";
import { sourceFingerprint, textHash, uncoveredPages, type PageReceipt, type ConversationPage, type ConversationSource } from "../domain/conversation.ts";

export class Tokens {
  private readonly encoding = getEncoding("cl100k_base");

  count(text: string): number {
    return this.encoding.encode(text, [], []).length;
  }

  uncovered(sources: readonly ConversationSource[], receipts: readonly PageReceipt[], budget: number): ConversationPage[] {
    return uncoveredPages(sources, receipts, Number.MAX_SAFE_INTEGER).flatMap((gap) =>
      this.pages([{ ...gap.source, text: gap.text }], budget).map((page) => ({
        ...page, source: gap.source, sourceHash: gap.sourceHash, from: gap.from + page.from, to: gap.from + page.to,
      })));
  }

  pages(sources: readonly ConversationSource[], budget: number): ConversationPage[] {
    if (!Number.isInteger(budget) || budget < 1) throw new Error("Token page budget must be a positive integer");
    const pages: ConversationPage[] = [];
    for (const source of sources) {
      const boundaries = [0];
      for (const point of source.text) boundaries.push((boundaries.at(-1) ?? 0) + point.length);
      for (let cursor = 0; cursor < boundaries.length - 1;) {
        let lower = cursor + 1;
        let upper = boundaries.length - 1;
        let selected = cursor;
        const from = boundaries[cursor] ?? 0;
        while (lower <= upper) {
          const middle = Math.floor((lower + upper) / 2);
          if (this.count(source.text.slice(from, boundaries[middle])) <= budget) {
            selected = middle;
            lower = middle + 1;
          } else upper = middle - 1;
        }
        if (selected === cursor) throw new Error("Token budget cannot fit one complete Unicode character");
        const to = boundaries[selected] ?? source.text.length;
        const text = source.text.slice(from, to);
        pages.push({ source, messageID: source.id, sourceHash: sourceFingerprint(source), from, to, text, pageHash: textHash(text) });
        cursor = selected;
      }
    }
    return pages;
  }
}
