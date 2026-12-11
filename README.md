# opencode-obsidian-memory

Memory for OpenCode V2 kept in Obsidian vaults as Markdown notes, reached through six tools and five commands.

## Requirements

- Node 22.19 or later (`engines` in `package.json`).
- OpenCode 2.4.1, with `@opencode/plugin`, `@opencode/ai` and `@opencode/client` at the same version.
- A folder for the global vault and one for each project you register.

## Install

OpenCode reads the `plugins` array of the project's `opencode.json`. Register the package there, by name or by
directory, and run `/memory-setup`:

```json
{ "plugins": ["opencode-obsidian-memory"] }
```

`package.json` exports the server plugin at `.`, the terminal part at `./tui` and the desktop part at
`./gui-experimental`; OpenCode's host resolves each part through those subpaths. The plugin writes only Markdown files
and `Memory.base` into a vault, and its databases stay outside.

## Vault contents

- One note per statement, at `<folder>/<statement>.md`. The statement is the filename and the body keeps the details.
- YAML frontmatter with `id` (ULID), `type`, `created`, `updated`, and, when they apply, `dontForget`, `archived`,
  `replaces` and `replacedBy`. The twelve types are `rule`, `procedure`, `constraint`, `fact`, `issue`, `question`,
  `decision`, `lesson`, `goal`, `risk`, `idea` and `reference`.
- `index.md` in the root and in each folder outside `archive/` and `_templates/`, linking child folders, and notes with
  their type.
- `_templates/<type>.md` for each type, and `Memory.base` with a table view of the notes.
- `archive/<path>` for retired notes, with `archived` set to the day; a replacement also records `replacedBy` and the
  successor's `replaces`.

Templates and `Memory.base` are written only when absent. A folder index is rewritten only while it still matches the
revision the index recorded, so a hand-edited index is kept.

## Tools

| Tool | Input | Result |
|---|---|---|
| `memory_search` | `query`, `vault` (`global`, `project` or `both`) | Notes ranked by score, with vault, path, type and body |
| `memory_get` | `vault`, `path` | The note; a path that is not a note reads that folder's `index.md`, and `""` is the root index |
| `memory_add` | `vault`, `folder`, `statement`, `type`, `body`, optional `dontForget` | The new note |
| `memory_update` | `vault`, `path`, optional `body`, `type`, `dontForget` | The note with `updated` set to the day |
| `memory_archive` | `vault`, `path` | The note moved under `archive/` |
| `memory_succeed` | `vault`, `path`, plus the fields of `memory_add` | The archived original and the successor, with reciprocal links |

`memory_add` refuses a blank body, a body longer than `limits.maxBodyChars` and a statement longer than
`limits.maxStatementChars`. `memory_succeed` refuses an archived original, an existing `archive/<path>` and an existing
successor, and journals its stages in the index so an interrupted publication resumes from its verified files.

## Commands

| Command | Action |
|---|---|
| `/memory-setup` | First setup, or the settings screen when the config is valid |
| `/memory-init` | Registers the working folder as a project with its own vault |
| `/memory-doctor` | Reports the config path and status, `compaction.keep.tokens`, vault problems, model availability, embeddings and the decision model; completes blank notes only when you answer |
| `/memory-export` | Writes one zip with the global vault, and the current project vault when one is registered, refusing collisions, symlinks and a destination inside a vault |
| `/memory-import` | Reads the project's `.memory` UTF-8 files, sends them to the consolidator model and saves the proposed notes without changing the sources |

`/memory-setup` and `/memory-init` are described in [docs/config.md](docs/config.md).

## Search

`memory_search` combines two indexes under the private folder: an SQLite FTS5 table of the note bodies and one vector
per note from the local `Xenova/multilingual-e5-small` model. A note scores by cosine similarity, plus the word index
score when the query appears literally in its path or body and the word index returned that note. The vectors are
cached by note hash and model identity, and the note table is rebuilt from the vault before each search.

## Recall

For each user message the decision model answers the gate question: below the gate cutoff nothing is added. Above it,
the global vault and the registered project vault, when there is one, are searched; Don't forget notes and notes
already loaded in the session are excluded, and each candidate is scored with the relevance question. The best ones are
added as a system block for that message, within `context.budgetChars`.

A candidate that cannot be scored is dropped alone and the session says how many. When the decision model fails,
nothing is added for that message, the session says so once, and no other model takes its place. Cutoffs come from the
config, with 0.5 for each as the Jev default and none for Laya. Recall stored for an earlier message is placed beside
that message in history, not replayed into the current system prompt.

## Observation and consolidation

At the end of each step and of each execution, the conversation text without a page receipt is cut into pages of about
`observer.chunkTokens` tokens, and up to `observer.concurrency` workers share the page queue, each sending its pages to
`observer.model`. A response that fails validation is sent once more with the validation error; a second failure ends
the run, and the session shows `Memory processing did not complete; use /memory-doctor.` A page that produced a receipt
is not sent again; a page without one is sent on the next run. An observation's citations must be literal substrings of
its page, and an instruction or an objective must cite an original user message, so assistant text, tool output and
files never become user authorization.

When the unconsumed observations exceed `consolidator.atPoolTokens` tokens, the consolidator keeps the newest ones up to
`consolidator.poolTargetTokens` and turns the older ones into notes in the global or project vault, through the same
path, type and limit rules as the tools. The planned notes, with their identities, are written to the session ledger
before publication, and each published file's revision is recorded before the plan is cleared. A publication that finds
a different file at a destination fails without overwriting it, and the plan stays in the ledger for the next run. The
journey stays within `consolidator.journeyTokens`.

Observation, consolidation and import never create a conversation: each model call goes through OpenCode's stateless text
generation, with no session, history or tools, so nothing appears in the session list. The instructions travel at the
start of the prompt, and the configured thinking level is applied only when the model has a variant of that name. The
decision model is Jev, called through OpenCode's decision generation, and Laya is called through its HTTP endpoint.

## Compaction

Memory fills the summary of OpenCode's compaction hook; it does not choose the boundary or the retention budget.
Without a model call, the block keeps the original user and system messages of the snapshot word for word, labels the
remaining evidence, observer notes, journey, earlier recall and consolidated records as not user authorization, and
appends the memory map within `compaction.mapTokens`. `/memory-doctor` reports OpenCode's `compaction.keep.tokens`,
15000 when no OpenCode config sets it.

The complete checkpoint is capped at the smaller of 32000 tokens and 8% of the session model's input window
(`limit.input`, otherwise `limit.context`), or 8000 tokens when that model is unavailable. Fixed instructions and
the map consume that same budget. Literal user and system instructions are never truncated: if they cannot fit,
compaction fails explicitly without replacing the stored checkpoint. Remaining space goes first to decisions and
pending work, then work state, artifacts and evidence, then durable observations and summaries. Omitted items are
disclosed; originals remain in the session ledger. Previously checkpointed observations and consolidated records
are not republished. Attribution and origin labels are preserved.

## Guard

When memory is configured, an `execute.before` tool hook inspects `read`, `write`, `edit`, `grep`, `glob`, `shell` and
`patch` inputs. A call that names a registered vault, a path inside one, or a symlink resolving into one is refused with
`Vault files are reachable only through memory_search and memory_get, never with file tools or the shell.` The shell
command is inspected as text and is not executed by the guard.

## Status and notices

The server publishes per-session status over RPC. The terminal and desktop parts show a message or a busy phase as a
toast and acknowledge it; a notice that is not acknowledged within two seconds is added as one synthetic message, and
memory's context, title, generation and compaction hooks leave those messages out.

## Files on disk

All of the plugin's state except the vaults lives under `opencode-obsidian-memory/` inside OpenCode's config folder
(`$OPENCODE_CONFIG_DIR`, or `$XDG_CONFIG_HOME/opencode`, or `~/.config/opencode`): `config.json`, `index/memory.sqlite`,
`sessions.sqlite` and `models/`.

## Configuration

`docs/config.md` lists every key with its type, default and limits, the accepted old shapes, the vault and project
rules, what `/memory-setup` and `/memory-init` do, and which settings are accepted but not connected. `docs/vision.md`
states the objective.

## Development

Run every command through the launcher, from the checkout root:

```sh
node scripts/develop.mjs npm install --ignore-scripts --no-audit --no-fund
node scripts/develop.mjs npm test
node scripts/develop.mjs npm run typecheck
node scripts/develop.mjs npm run lint
node scripts/develop.mjs npm run build
node scripts/develop.mjs npm run test:host
node scripts/develop.mjs npm run test:model
node scripts/develop.mjs npm run test:e2e
node scripts/develop.mjs npm run test:desktop
```

The launcher prints the paths it resolved and runs the command with `HOME`, `USERPROFILE`, `XDG_CONFIG_HOME`,
`XDG_CACHE_HOME`, `XDG_DATA_HOME`, `XDG_STATE_HOME`, `TMPDIR`, `OPENCODE_CONFIG_DIR` and npm's cache, user config and
global config pointed below `<system temp>/opencode/<checkout>`, with `OPENCODE_DB=:memory:`. npm's registry is
`https://registry.npmjs.org/`. It refuses a profile directory reached through a symlink, and apart from `PATH` and the
Windows system variables it passes through only `OPENCODE_BIN`, `DOCKER_HOST`, `OMNIROUTE_URL`, `OMNIROUTE_API_KEY` and
`TYPESAFE_API_KEY` from the caller. It also passes the caller's `HOME` as `OPENCODE_CREDENTIAL_HOME`, which the suites
that need a provider read to resolve the OmniRoute credential when the environment variables are absent.

`build` compiles the TypeScript sources with `tsc -p tsconfig.build.json` and writes the desktop bundle to
`dist/gui-experimental.cjs` with Vite.

## Test suites

`npm test` runs offline: domain rules, services and use cases on a real temporary disk, and the scripts. No model, no
network.

`npm run test:host` runs the command, terminal, packed-package, inference-denial, context and notice scenarios. They
start the real `opencode serve` from `@opencode/cli` (or `OPENCODE_BIN`) with a temporary home, config folder and
project, and no provider credentials; a test-only plugin rejects the generation, context and model-request hooks, and
macOS additionally denies outbound network in the child process. The package scenario installs the tarball produced by
`npm pack`.

`npm run test:e2e` runs every end-to-end scenario, the offline ones and the ones that drive a real conversation with
the real models: `omniroute/cc/claude-haiku-5-5` and `typesafe/jev-1.14.0`. The URL and key come from `OMNIROUTE_URL`
and `OMNIROUTE_API_KEY` when set and otherwise read-only from the user's OpenCode config and credential database, and
`TYPESAFE_API_KEY` the same way. No secret is printed or written to a file.

`npm run test:model` runs the live model scenarios: the local E5 download and inference, and real Laya on
Python 3.12 via `uv run --with laya[serve]==0.4.8`. It needs `uv` on `PATH`.

`npm run test:desktop` builds `tests/helpers/Desktop.Dockerfile` for `linux/arm64`, installs the OpenCode Desktop 2.4.1
package after checking its SHA-256, and starts a container with no host mounts, no published ports and no network. The
scenario drives the application's own dialogs through Xvfb, xdotool and tesseract and checks the exported bytes. It
needs a Docker daemon able to run `linux/arm64`; `DOCKER_HOST` reaches it through the launcher.

## Continuous integration

`.github/workflows/ci.yml` runs one Windows job with three suites and one Linux job, each with a five-minute limit and
Node 22.19:

- Windows `offline`: `npm test`, `npm run lint`, `npm run typecheck` and `npm run build`.
- Windows `models`: `npm run test:model`, after `npm run build`, with `uv` installed.
- Windows `e2e`: `npm run test:e2e`, after `npm run build`, with the `OMNIROUTE_URL`, `OMNIROUTE_API_KEY` and
  `TYPESAFE_API_KEY` repository secrets.
- Linux ARM64 `desktop-acceptance`: `node scripts/desktop-test.mjs`, started directly rather than through the launcher.

The Windows suites install with `npm ci` and run every npm command through `scripts/develop.mjs`. A final
`Complete acceptance` job passes only when all of them pass.

## Releases

A push to `main` runs `.github/workflows/release.yml`, which reuses the CI above and then releases only when it
passes. `git-cliff` reads the Conventional Commits since the last tag and computes the next version
(`cliff.toml`): `feat` bumps the minor, `fix` and `perf` bump the patch, and commits of the types `build`, `chore`,
`ci`, `docs`, `refactor`, `style` and `test` release nothing on their own. When a version is due, the workflow
bumps `package.json`, `package-lock.json` and `CHANGELOG.md`, commits `chore(release): vX.Y.Z [skip ci]`, tags it,
builds, packs one tarball, checks that it holds the server, terminal and desktop entry points, publishes that
tarball to npm through Trusted Publishing with provenance, waits for the version to appear in the registry, pushes the
commit and the tag, and creates the GitHub release with the tarball attached.
