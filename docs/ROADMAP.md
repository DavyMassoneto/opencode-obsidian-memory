# Roadmap

The six phases in [VISION.md](VISION.md) (decision 6). Phases 1 to 5 are done; phase 6 is open. The end-to-end
scenarios named under each phase are the ones that cover it.

## Done

1. **Base.** The V2 plugin (`Plugin.define`), the config, the two vaults, the six memory tools and the vault guard.
   Proven by `tests/e2e/plugin-load.e2e.test.ts`, `memory-tools.e2e.test.ts`, `memory-commands.e2e.test.ts` and
   `vault-guard.e2e.test.ts`.
2. **Memory in the chat.** Don't forget notes and the memory map in the system prompt.
   `tests/e2e/memory-block.e2e.test.ts`, `memory-map.e2e.test.ts`.
3. **Relevant memory.** The Jev gate and relevance decision, the memory agent and the notes added after the message.
   `tests/e2e/relevant-memory.e2e.test.ts`, `completion-reasoning.e2e.test.ts`.
4. **Commands with dialogs.** `/memory-setup`, `/memory-init`, `/memory-import`, `/memory-export` and `/memory-doctor`,
   with the terminal and desktop dialogs, their toasts and status, and OpenCode's question form where no own part
   exists. `tests/e2e/tui.e2e.test.ts`, `desktop.e2e.test.ts`, `web.e2e.test.ts`, `memory-import.e2e.test.ts`,
   `memory-data-folder.e2e.test.ts`.
5. **Observation cycle.** The observer, memory compaction against OpenCode's `compaction.keep.tokens`, the consolidator,
   the origin checks and the helper sessions. `tests/e2e/compaction.e2e.test.ts`, `consolidation.e2e.test.ts`,
   `observation-cycle.e2e.test.ts`, `observation-authorship.e2e.test.ts`, `observation-origin.e2e.test.ts`,
   `observation-before-cut.e2e.test.ts`, `observation-code-mode.e2e.test.ts`.

## Open

### Phase 6 — release

- **CI.** There is no workflow yet. `npm run test:e2e` is meant to run on windows-latest for every push, with
  `OMNIROUTE_URL`, `OMNIROUTE_API_KEY` and `TYPESAFE_API_KEY` from repository secrets; lint, typecheck and `npm test`
  on Windows, macOS and Linux.
- **npm release.** The package is not on npm (`npm view opencode-obsidian-memory` returns 404) and the repository has no
  `CHANGELOG.md`. `dist/gui-experimental.cjs` is listed in `files` but `dist/` is ignored by git, so a release must run
  `npm run build:gui` before publishing or the desktop bundle is missing. `cliff.toml` and `git-cliff` are in place for
  the changelog and the version bump.

### To do

- **Real tests for the remote embeddings providers** (`openai`, `google`) once the source of a real key is decided
  (AGENTS.md, Tests). Their request shape is tested offline; no real provider is. AGENTS.md also names an `http`
  provider, which the config schema does not have (`local`, `openai` and `google` only).
- **Jev 1.14.0 cutoffs.** The 0.5/0.5 starting value was not re-measured; [decision-thresholds.md](decision-thresholds.md)
  covers Laya only.
