# Vision

opencode-obsidian-memory gives the OpenCode V2 coding agent long-term memory stored as Obsidian-native Markdown notes:
the file name is the statement, the body is the detail and the frontmatter gives the type. Every note is readable and
editable in Obsidian or any editor; `/memory-setup` configures the plugin and `/memory-doctor` checks it.

## Experience

- Session start adds the "Don't forget" notes and the memory map to the system prompt; when a message needs memory, the
  decision model says so and the notes that help are searched, scored and added after it.
- An observer records dated observations in the session; a consolidator turns the oldest into vault notes without
  asking.
- On compaction the summary keeps the objective, the work state and the evidence, so the resumed agent carries on.

## Decisions

### Host

- New repository: the host-independent core came from pi, not the pi layer. OpenCode V2 only (`@opencode/plugin`,
  `Plugin.define`, config key `plugins`); V1 is not supported.

### Dialogs and status

- Commands use the terminal or desktop part's own dialog, and OpenCode's question form when no own part exists (the web
  app) or nobody answers.
- Notices are toasts there and a session message elsewhere; the observation status shows in each client's own place.

### Decision model

- Jev: TypeSafe's fixed `jev-1.14.0` through OpenCode's catalog with the user's `TYPESAFE_API_KEY`; changing the version
  is the user's decision.
- Laya runs locally with no shipped cutoffs: the gate and relevance thresholds are set in `/memory-setup`, otherwise
  per-message memory stays off.

### Compaction

- OpenCode performs every compaction and owns `compaction.keep.tokens`; the package has no setting for it and supplies
  the summary for OpenCode's snapshot, covering the whole snapshot including the kept part. `/memory-doctor` reports
  the configured value or the default 15000.

### Local data

- Config, index and model cache live in `~/.config/opencode/opencode-obsidian-memory`; credentials stay with OpenCode and
  the environment; vaults are never copied, moved or deleted.

### Helper sessions

- Import, observer, consolidator and origin checks run in a titled helper session, reused during the task, deleted at
  the end and visible in the session list while it runs.

### Upgrade from pi

- No pi config import: `/memory-setup` and `/memory-init` run again and vaults and notes stay.

### Tests

- Tests never show on the user's screen and nobody tests manually: a private Windows desktop for the app, headless
  browsers and a pseudo-terminal.

## Origin

Started as the V2 port of `pi-obsidian-memory`: the host-independent core was copied, the pi layer was not. That
project is reference only; its decisions carry over unless replaced here.
