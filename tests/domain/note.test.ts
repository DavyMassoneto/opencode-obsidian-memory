import { describe, expect, it } from "vitest";
import { notePath, readNote, writeNote } from "../../src/domain/note.ts";

describe("editable memory notes", () => {
  it("round trips the entire body and structured metadata", () => {
    const note = {
      metadata: {
        id: "01JABCDE7XKQ2M9V3RTN8WPZ5F",
        type: "rule" as const,
        created: "2026-12-07",
        updated: "2026-12-07",
        dontForget: true as const,
      },
      body: "Use pnpm.\n\nPreserve every line, including the final instruction.",
    };
    expect(readNote(writeNote(note))).toEqual(note);
  });

  it("refuses malformed frontmatter rather than inventing metadata", () => {
    expect(() => readNote("A manually created blank note")).toThrow("frontmatter");
    expect(() => readNote("---\nid: duplicate\n---\nbody")).toThrow();
  });

  it.each(["../outside", "/absolute", "a\\b", "a/b", ".", "CON", "name."])(
    "rejects an unsafe statement %s",
    (statement) => expect(() => notePath("", statement)).toThrow(),
  );

  it.each(["../outside", "/absolute", "archive", "_templates", "a//b"])(
    "rejects an unsafe or reserved active folder %s",
    (folder) => expect(() => notePath(folder, "Use pnpm")).toThrow(),
  );

  it("places a statement in a nested topic folder", () => {
    expect(notePath("tools/packages", "Use pnpm")).toBe("tools/packages/Use pnpm.md");
  });

  it("reads dated archives and replacement wikilinks without discarding them", () => {
    const source = "---\nid: 01JABCDE7XKQ2M9V3RTN8WPZ5F\ntype: rule\ncreated: 2026-12-07\nupdated: 2026-12-07\narchived: 2026-12-07\nreplacedBy: '[[tools/Use pnpm]]'\n---\n\nOld instruction.\n";
    expect(readNote(source).metadata).toMatchObject({
      archived: "2026-12-07",
      replacedBy: "[[tools/Use pnpm]]",
    });
    expect(() => readNote(source.replace("archived: 2026-12-07", "dontForget: false"))).toThrow();
  });
});
