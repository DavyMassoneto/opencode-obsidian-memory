# Roadmap

The six phases in [VISION.md](VISION.md) (decision 6). All six phases are done. The end-to-end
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
   `observation-before-cut.e2e.test.ts`, `observation-code-mode.e2e.test.ts`, `helper-sessions.e2e.test.ts`.
6. **Release.** CI on windows-latest runs lint, typecheck, `npm test`, the GUI build and the e2e suite on every push;
   `release.yml` bumps with git-cliff, writes `CHANGELOG.md`, tags, publishes to npm and creates the GitHub release.
   `opencode-obsidian-memory@0.1.0` is on npm with `dist/gui-experimental.cjs` in the tarball.

## Open

### To do

- **Publish through OIDC.** npm has a trusted publisher for `DavyMassoneto/opencode-obsidian-memory`, `release.yml`.
  `release.yml` still publishes with the `NPM_TOKEN` granular token, which npm revokes in January 2027 (bypass-2FA
  tokens); drop `NODE_AUTH_TOKEN` from the publish step before then and prove it on a release.

- **Real tests for the remote embeddings providers** (`openai`, `google`) once the source of a real key is decided
  (AGENTS.md, Tests). Their request shape is tested offline; no real provider is.
- **Jev 1.14.0 cutoffs.** The 0.5/0.5 starting value was not re-measured; [decision-thresholds.md](decision-thresholds.md)
  covers Laya only.
