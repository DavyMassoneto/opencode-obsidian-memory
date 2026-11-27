# AGENTS.md

An OpenCode plugin that stores the agent's long-term memory in Obsidian vaults. Ported from `pi-obsidian-memory`:
the host-independent core (domain, services, usecases, shared) is the same, and the plugin layer replaces the pi one.

Git worktrees always go in `.worktrees/` (ignored by git).

## Layers

opencode → usecases → services → domain. Each layer imports only the one right below it (enforced by Biome).

- domain: pure rules, no I/O.
- services: one resource each (vault, index, config, LLM, clock), speaking in domain terms. Paths always arrive as
  parameters; only the opencode layer knows the real ones.
- usecases: combine services into one operation; every entry point goes through them.
- opencode: the V2 plugin (`Plugin.define`), its events, tools and commands; no logic.
- shared: outside the ladder; every layer may import it, it imports no layer. Only generic result types, no product
  rules.

## Code

- No comments. Make the code explain itself with descriptive names; if something still seems to need a comment, ask
  the user.
- No catch-all types. A type that accepts any shape (a recursive union of every JSON or YAML value, `Record` of
  anything, a generic used only to dodge a type) is `any` under another name, as is passing a library's `any` on.
  Validate external data at the boundary: read only the shape the format allows, refuse the rest as a problem, and
  give the result a type that says exactly that shape.

## Tests

- Test what can be wrong in a way lint and typecheck can't catch. Pure wiring, types and constants need no test.
  When unsure whether something needs a test, ask the user.
- TDD is mandatory: red (write the test, see it fail), green (write the code that makes it pass), refactor (clean up
  with all tests passing). For a bug fix, the failing test reproduces the bug.
- No simulated tests: nothing fakes OpenCode, the LLM, Jev, Laya, embeddings or the clock (no fake plugin contexts, no
  `vi.fn`, `vi.mock` or `vi.spyOn`, no fake timers or system time). The simulated tests that still exist are deleted
  area by area, each only after that area's end-to-end scenario passes, and only the tests that simulate. The remote
  embeddings providers (`openai`, `google`) get real tests once the source of a real key is decided.
- `npm test` is offline: pure domain tests, and services and usecases tests on a real temporary disk that simulate
  nothing, with no model and no network.
- `npm run test:e2e` is real and runs in CI on windows-latest for every push; a release needs it green. It runs the
  real `opencode serve` (taken from `@opencode/cli`, or `OPENCODE_BIN`) with a temporary home, `OPENCODE_CONFIG_DIR`
  and `OPENCODE_DB=:memory:` and a temporary project folder, with temporary vaults. The package is loaded the way a
  user installs it: the config `plugins` array points at the package directory. The conversation model is the
  OmniRoute provider with `cc/claude-haiku-5-5`: `OMNIROUTE_URL` and `OMNIROUTE_API_KEY` come from the environment when
  set (CI gets them from a GitHub secret); when they are not, the helper reads the URL from the user's
  `~/.config/opencode/opencode.jsonc` and the keys read-only from OpenCode's `credential` table in
  `~/.local/share/opencode/opencode.db`, and passes them to the child through its environment. `TYPESAFE_API_KEY`, for
  the real Jev, is resolved the same way. No secret is ever printed or written to a file. The test client speaks HTTP to
  the API and reads
  `GET /api/event` (SSE) at the same time as the POST that runs a command, because the POST only answers when the
  command finishes; it acts as the user and answers the forms. Every result is checked on disk. One scenario loads the
  package the way the user installs it, which proves OpenCode loaded the plugin, and checks it in the server's own
  `/api/plugin` list. It runs one test file at a time, and only one e2e run at a time.
- `npm run test:model` runs the live model tests: Laya, the local embeddings model and the real model download. Run it
  when asked or when a model changes; measured numbers go to `docs/`.
- Files and vaults: real disk in a temp folder. Tests never touch the user's real vaults, config or OpenCode folders.
- vitest. `tests/` mirrors `src/` (`src/services/vault/save.ts` → `tests/services/vault/save.test.ts`); live model
  tests mirror it too and end in `.model.test.ts`. The one exception: end-to-end scenarios live in
  `tests/e2e/<area>.e2e.test.ts`.
- Shared test helpers live in `tests/helpers/` (one file per topic), imported from `#test-helpers`; test files hold
  only tests.

What each kind of test proves, and how:

- domain: the rule gives the exact output for each input, edge and error cases included. Plain calls, no disk.
- services: the resource is used correctly. Assert the final state of the resource (files, content), not only the
  return value, on a real temporary disk. Services that only speak to a model are proven by `test:model` or `test:e2e`.
- usecases: the flow is right, on real services: a real temporary disk in `npm test`, or the live model in
  `test:model`. Failures come from real conditions (no Jev key, unreadable script, invalid config, a note changed on
  disk).
- opencode (`tests/e2e`): one scenario per area drives the real `opencode serve` as the user would and checks what the
  user and the LLM see and what is on disk.
