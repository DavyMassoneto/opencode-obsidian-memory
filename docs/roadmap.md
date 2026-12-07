# Roadmap

The one place that records what is done and what comes next. Status follows the implementation and the test files named
under each capability, not a run of the suite.

## Done

- [x] **Plugin host.** The V2 plugin, the config, the two vaults, the six memory tools and the vault guard, plus the
  single setup notice when no config exists. Covered by
  [`plugin-load.e2e.test.ts`](../tests/e2e/plugin-load.e2e.test.ts) and
  [`vault-guard.e2e.test.ts`](../tests/e2e/vault-guard.e2e.test.ts).
- [x] **Memory in the chat.** Don't forget notes and the memory map in the system prompt. Covered by
  [`memory-block.e2e.test.ts`](../tests/e2e/memory-block.e2e.test.ts) and
  [`memory-map.e2e.test.ts`](../tests/e2e/memory-map.e2e.test.ts).
- [x] **Relevant memory.** The Jev gate and relevance decision, the memory agent and the notes added after the message,
  with no substitute when the decision model is unavailable. Covered by
  [`relevant-memory.e2e.test.ts`](../tests/e2e/relevant-memory.e2e.test.ts).
- [x] **Commands and dialogs.** `/memory-setup`, `/memory-init`, `/memory-import`, `/memory-export` and
  `/memory-doctor`, with the terminal and desktop dialogs, their toasts and status, OpenCode's question form where no
  own part exists, and the data folder under OpenCode's config. Covered by
  [`tui.e2e.test.ts`](../tests/e2e/tui.e2e.test.ts) and [`web.e2e.test.ts`](../tests/e2e/web.e2e.test.ts).
- [x] **Observation cycle.** The observer, the summary and checkpoint supplied through OpenCode's compaction hook with
  `compaction.keep.tokens` left to OpenCode, the consolidator, the origin checks and the helper sessions. Covered by
  [`observation-cycle.e2e.test.ts`](../tests/e2e/observation-cycle.e2e.test.ts) and
  [`compaction.e2e.test.ts`](../tests/e2e/compaction.e2e.test.ts).
- [x] **Release.** [CI](../.github/workflows/ci.yml) runs on windows-latest with lint, typecheck, `npm test` and the
  GUI build, and a separate job runs the e2e suite; [release](../.github/workflows/release.yml) bumps with git-cliff,
  writes `CHANGELOG.md`, tags, publishes to npm with `NPM_TOKEN` and creates the GitHub release. `CHANGELOG.md` records
  0.1.2 (2026-11-28) as the latest release.

## Next steps

- [ ] **Publish through OIDC.** `release.yml` publishes with the granular `NPM_TOKEN` (`NODE_AUTH_TOKEN` in the publish
  step). Drop the token so the release goes through npm's OIDC trusted publisher, and prove it on a release, before npm
  removes direct publishing with bypass-2FA tokens.
- [ ] **Connect and test the remote embeddings providers.** `src/opencode/semantic/runtime.ts` leaves `openai` and
  `google` unavailable; `tests/usecases/semantic-provider/remote.test.ts` only checks that the port refuses an empty
  request before any network call. Real calls need tests once the source of a real key is decided (AGENTS.md, Tests).
- [ ] **Measure the Jev cutoffs.** Jev 1.14.0 keeps TypeSafe's 0.5/0.5 starting value; it was not re-measured. The Laya
  measurement is in [laya-evaluation.md](laya-evaluation.md).
