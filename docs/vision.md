# Objective

Give OpenCode V2 long-term memory in Obsidian vaults, kept as editable Markdown, without confusing the assistant's
proposals, file contents or tool results with the user's instructions.

When memory is configured, the global vault is always read. A project vault is the one registered for the most
specific folder containing the working directory; with none registered, only the global vault is used and
project-scoped tools refuse. Each note states one point: its filename is the statement and its body keeps the details.

Relevant recall per message, observation and consolidation of conversations, and compaction with attribution and
recoverable evidence are part of the product. The decision model answers one gate and one relevance question: Jev
defaults to 0.5 for each cutoff, and Laya has no default, so both cutoffs must be set for it. OpenCode owns the
compaction boundary and the retention budget; memory fills the compaction summary.

The configuration format is described in [config.md](config.md), and the package exposes the server, terminal and
desktop entrypoints.
