# opencode-obsidian-memory

Durable memory for OpenCode V2, stored as editable Obsidian Markdown notes.

The implementation is present in this orphan worktree; full remote-model acceptance is blocked. This is not an approved replacement or a release.

## Verified slice

- The server package loads through OpenCode's normal `plugins` entry.
- `memory_add`, `memory_get`, `memory_update`, `memory_search`, `memory_archive` and `memory_succeed` operate on real vault files.
- Search combines SQLite FTS5 words with actual local multilingual E5 embeddings and refreshes from the real files.
- Notes retain ULIDs, dated metadata and replacement wikilinks. Retired notes move to `archive/` with their topic folders.
- The vault guard refuses named vault paths and resolved symlink aliases in file-tool calls. Shell commands are inspected as text, not executed by the guard.
- Configuration is strict, supports the documented legacy migrations, and checks the snapshot before publication.
- Physical vault/config/index identities are checked through real symlink ancestors before reading or publishing configuration.
- Root and nested folder indexes, twelve editable templates and `Memory.base` are generated without overwriting user-edited assets.
- Replacement publication has a persistent typed journal: conflicting preexisting archives are rejected before changing the original, and interrupted writes can resume only from their verified publications.
- The deterministic conversation core validates literal citations and page coverage, preserves full original user/system instructions, and persists per-session snapshots, observations and checkpoints in SQLite with optimistic concurrency.
- `/memory-setup` repairs configuration with explicit publication consent and edits settings; `/memory-init` registers the current project without moving vaults.
- `/memory-doctor` diagnoses real vault files and completes blank notes only after explicit answers. It checks Jev's active catalog without a remote probe and runs an actual diagnostic inference when Laya is selected.
- `/memory-export` writes one ZIP with global and current-project vault bytes, including archives and Obsidian assets; collisions, symlinks and destinations inside registered vaults are refused.
- Command forms run in the real host without inference or provider credentials. The terminal part answers export through its own dialogs in a real private pseudo-terminal.
- The actual OpenCode Desktop 2.4.1 Linux release answers export through its own dialogs on a private Xvfb display in an unmounted container; the ZIP's exact CRLF bytes are checked afterwards.
- A tarball produced by `npm pack` is installed in a temporary profile and loaded by the real host; its setup command publishes settings on disk.
- `/memory-import` reads real UTF-8 `.memory/` files without changing them and calls the configured consolidator through a real helper session. Proposals require literal source quotes, page hashes and unchanged configuration/source snapshots. Empty imports create no helper.
- Initial context, observer, consolidation and compaction are connected to OpenCode's public hooks and real paginated history. Compaction preserves full original user/system instructions without waiting for a model or the consolidator.
- Recall publishes only the current prompt's complete selected notes within `context.budgetChars`; pinned notes stay outside that budget. Earlier cached recall stays beside its original visible prompt in request history and survives checkpoints, not in an accumulated current system block.
- Pending consolidation reconciles current destinations and limits with its planned identities. Verified published bytes remain at their original roots; only unpublished notes are retargeted. Incompatible limits retain an explicit pending problem and published effects until compatible settings allow completion.
- Actual Laya 0.4.8 and E5 ran through the real host context hook and loaded a vault note while conversation inference was denied. Laya still ships no cutoffs; tests explicitly supply their own.
- Typed RPC carries processing phases and acknowledged notices to the TUI and GUI. Without an acknowledgement, a non-resuming native notice waits for the next session wake; delivered notices are removed from model contexts and observation sources.

The real-model scenarios exercise the six tools and the host's actual `read` tool. They do not simulate OpenCode, a model or filesystem.

## Acceptance still blocked

The live OmniRoute/Jev acceptance scenarios for import, observer/consolidation, complete conversational compaction and Jev recall remain enabled but have not been rerun with the rejected credentials. No replacement model or credential is used.

`memory_get` reads note paths and folder indexes (`""` is the root). Setup can create or attach a vault. Desktop export passed on Linux. Windows validation is available through GitHub Actions `windows-latest`, not dependent on another user-held machine. Its execution is coordinated separately; no commit or push was made here. This implementation is not ready to replace the installed product before its remote-model acceptance passes.

OpenAI and Google embedding configurations remain accepted but are not connected, matching the existing public settings contract. A selected remote provider is refused rather than silently replaced with the local model.

## Development

Node 22.19 or later is required. OpenCode and its SDK are pinned to 2.4.1.

Run from this checkout:

```sh
node scripts/develop.mjs npm install --ignore-scripts --no-audit --no-fund
node scripts/develop.mjs npm test
node scripts/develop.mjs npm run typecheck
node scripts/develop.mjs npm run lint
node scripts/develop.mjs npm run build
node scripts/develop.mjs npm run test:host
node scripts/develop.mjs npm run test:model
node scripts/develop.mjs npm run test:e2e
```

The development launcher prints its resolved paths before running anything and isolates HOME, configuration, caches, temporary files and npm's profile below the system temporary directory's `opencode/` folder. It refuses symlinked profile directories before creating them.

Biome enforces the layer direction (`opencode → usecases → services → domain`) and refuses explicit `any`. Its configured import restriction was checked against an actual invalid domain-to-usecase import, which failed with `Domain imports no upper layer.`; the probe file was removed.

CI separates `no-inference` (offline tests, lint, typecheck, build and real host controls, without provider secrets) from `inference` (the unchanged full real e2e suite). `complete-acceptance` always checks both results and fails unless both succeeded; a missing/rejected credential is not a skip or a green complete acceptance. Builds pass between jobs as an artifact.

Concurrency cancels obsolete runs only for the same repository/ordinary branch. Default-branch, release-prefixed branch and tag runs have unique run/attempt groups, preserving even their pending runs. `scripts/ci-cache.mjs` exports the launcher's actual npm `_cacache` for the OS/architecture/lockfile cache, rather than caching the runner's unused default npm directory. An actual offline `npm ci` installed all 434 packages from that content cache after warming it. There is no Chromium/Playwright/Puppeteer consumer in scripts/tests: TUI uses node-pty and Desktop uses the actual application plus X11/OCR, so no decorative Chromium cache is configured.

`npm test` is offline. The e2e command starts a private `opencode serve --service` with an in-memory database and its own service-registration path. It uses `omniroute/cc/claude-haiku-5-5`; the URL and key come from the environment or read-only from the existing OpenCode configuration/credential sources. File-based credential references are resolved in memory. Nothing copies the user's credential database or writes a provider key into test configuration.

`test:host` selects commands, pseudo-terminal, installed-package, inference-denial/context and notice-delivery scenarios. It resolves no provider credentials. A real test-only plugin rejects generation/context/model-request hooks without replacing a provider; macOS also denies external network in the child process sandbox. Its control scenario measures the rejection counters, including whether a notice reached the prospective model context. The package scenario uses the real npm registry. `build` produces server/TUI JavaScript and the GUI bundle together.

`test:model` runs real E5 downloads/inference and real Laya, including an actual OpenCode context-hook scenario with conversation inference denied. It needs `uv` on PATH and downloads Laya 0.4.8, Python and model dependencies into temporary private profiles. It never uses OmniRoute or Jev credentials and claims no Laya cutoff calibration.

`npm run test:desktop` builds the official Linux ARM64 Desktop 2.4.1 release into a temporary Docker test environment, verifies its SHA-256 and drives its own dialogs using X11 input and screen OCR. Runtime has no host mounts, exposed ports, provider credentials or external network. It needs a Docker daemon; if that daemon is selected by a user-home Docker context, pass its socket through `DOCKER_HOST` to the development launcher rather than copying that context into the isolated profile.

All scenarios remove their temporary vaults and stop only their own child server. No browser window is opened. Runtime results and red/green evidence are recorded in [docs/evidence.md](docs/evidence.md).

The latest complete e2e run is not green: the configured OmniRoute credential was rejected with HTTP 401, independently reproduced against `/models`. Earlier targeted scenarios passed; current revalidation needs a valid credential.
