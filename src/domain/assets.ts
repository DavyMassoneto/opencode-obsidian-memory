import { noteType, type Note } from "./note.ts";

export type VaultAsset = { path: string; content: string; update: boolean };

export function vaultAssets(notes: readonly { path: string; note: Note }[], folders: readonly string[]): VaultAsset[] {
  const indexes = folders.map((folder): VaultAsset => {
    const prefix = folder ? `${folder}/` : "";
    const children = folders.filter((candidate) => candidate.startsWith(prefix) &&
      candidate !== folder && !candidate.slice(prefix.length).includes("/"));
    const entries = notes.filter((entry) => entry.path.startsWith(prefix) &&
      !entry.path.slice(prefix.length).includes("/"));
    const lines = [
      `# ${folder || "Memory"}`,
      "",
      ...children.sort().map((child) => `- [[${child}/index|${child.slice(prefix.length)}]]`),
      ...entries.map((entry) => {
        const statement = entry.path.slice(prefix.length, -3);
        return `- [[${entry.path.slice(0, -3)}|${statement}]] — ${entry.note.metadata.type}${entry.note.metadata.dontForget ? " — don't forget" : ""}`;
      }),
      "",
    ];
    return { path: `${prefix}index.md`, content: lines.join("\n"), update: true };
  });
  return [
    ...indexes,
    ...noteType.options.map((type) => ({
      path: `_templates/${type}.md`,
      content: `---\nid: "{{id}}"\ntype: ${type}\ncreated: "{{date:YYYY-MM-DD}}"\nupdated: "{{date:YYYY-MM-DD}}"\n---\n\nDescribe one ${type} in English.\n`,
      update: false,
    })),
    {
      path: "Memory.base",
      content: 'filters:\n  and:\n    - \'file.ext == "md"\'\n    - \'!file.inFolder("archive")\'\n    - \'!file.inFolder("_templates")\'\n    - \'file.name != "index"\'\nviews:\n  - type: table\n    name: Memory\n    order:\n      - file.name\n      - type\n      - dontForget\n      - updated\n',
      update: false,
    },
  ];
}
