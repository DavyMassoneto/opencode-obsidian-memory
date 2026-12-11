# Config

One JSON file per machine, outside the vaults:
`$OPENCODE_CONFIG_DIR/opencode-obsidian-memory/config.json`. When `OPENCODE_CONFIG_DIR` is unset it is
`$XDG_CONFIG_HOME/opencode/opencode-obsidian-memory/config.json`, and `~/.config/opencode/...` when neither is set.
`/memory-setup` and `/memory-init` write it; the settings are changed in the `/memory-setup` screen. Reading the file
only reads and validates it: no model call, no download and no credential lookup.

The same folder holds `index/memory.sqlite` (note index, vectors and the replacement journal), `sessions.sqlite` (the
per-session ledger) and `models/` (the downloaded embedding model).

## Complete format

Every key below is written by `/memory-setup`, and every object is strict: an unknown field invalidates the file. A
file without `consolidator` is read with the observer's model and the consolidator defaults, and the Old configs
section lists the other accepted shapes. The chat model references in this example are placeholders; `/memory-setup`
writes the models you choose.

```json
{
  "global": { "vault": "/Users/me/Obsidian/Global memory" },
  "projects": [
    { "name": "loja", "folder": "/Users/me/Projects/loja", "vault": "/Users/me/Obsidian/loja" }
  ],
  "limits": { "maxBodyChars": 1000, "maxStatementChars": 100 },
  "observer": {
    "model": { "provider": "omniroute", "id": "cc/claude-haiku-5-5" },
    "thinking": "low",
    "chunkTokens": 10000,
    "concurrency": 4
  },
  "compaction": { "mapTokens": 2000 },
  "consolidator": {
    "model": { "provider": "omniroute", "id": "cc/claude-haiku-5-5" },
    "thinking": "medium",
    "atPoolTokens": 15000,
    "poolTargetTokens": 10000,
    "journeyTokens": 1000
  },
  "memoryAgent": { "model": { "provider": "omniroute", "id": "cc/claude-haiku-5-5" } },
  "context": { "budgetChars": 12000 },
  "embeddings": { "provider": "local", "model": "Xenova/multilingual-e5-small" },
  "decisionModel": { "provider": "typesafe", "model": "jev-1.14.0" }
}
```

A chat model reference is exactly `{provider, id}`, both nonblank strings. An absolute path is any path that
`path.posix.isAbsolute` or `path.win32.isAbsolute` accepts.

## Keys, limits and setup defaults

| Key | Required value | Setup or default |
|---|---|---|
| `global.vault` | Absolute vault folder | The folder you choose; never invented |
| `projects` | Array of `{name, folder, vault}` | `[]` |
| `projects[].name` | Nonblank, unique ignoring case | `/memory-init` suggests the folder name; an existing registration keeps its name |
| `projects[].folder` | Absolute working folder, unique after the normalization below | The folder `/memory-init` runs in |
| `projects[].vault` | Absolute vault folder | The folder you choose |
| `limits.maxBodyChars` | Positive integer | 1000 |
| `limits.maxStatementChars` | Positive integer | 100 |
| `observer.model` | `{provider, id}` | The chat model chosen for the observer and the consolidator |
| `observer.thinking` | `off`, `minimal`, `low`, `medium`, `high`, `xhigh` or `max` | `low` |
| `observer.chunkTokens` | Positive integer: tokens of conversation in one observed page | 10000 |
| `observer.concurrency` | Positive integer: observers that run at the same time | 4 |
| `compaction.mapTokens` | Positive integer: token budget of the memory map | 2000 |
| `consolidator.model` | `{provider, id}` | The observer model |
| `consolidator.thinking` | A thinking level, as for the observer | `medium` |
| `consolidator.atPoolTokens` | Positive integer: unconsumed observation tokens at which the consolidator runs | 15000 |
| `consolidator.poolTargetTokens` | Positive integer: tokens of the newest observations left after it runs | 10000 |
| `consolidator.journeyTokens` | Positive integer: size of the journey; a longer one is refused | 1000 |
| `memoryAgent.model` | `{provider, id}` | The chat model chosen for memory work; no current operation calls it |
| `context.budgetChars` | Positive integer: characters of relevant notes added to one message | 12000 |
| `embeddings` | One exact alternative below | `{"provider":"local","model":"Xenova/multilingual-e5-small"}` |
| `decisionModel` | One exact alternative below | `{"provider":"typesafe","model":"jev-1.14.0"}` |
| `decisionModel.gateThreshold` | Optional number from 0 to 1: memory is searched when the gate probability is above it | Absent |
| `decisionModel.relevanceThreshold` | Optional number from 0 to 1: a note is kept when its probability is at least this | Absent |

`context.budgetChars` limits the relevant notes added to a message. Don't forget notes do not consume it: they load in
full into the session's initial context. How much conversation stays word for word after a compaction is not in this
file; it is OpenCode's `compaction.keep.tokens`, which `/memory-doctor` reports.

Embeddings accept only these pairs, with no other fields:

- `{"provider":"local","model":"Xenova/multilingual-e5-small"}`
- `{"provider":"openai","model":"text-embedding-3-small"}`
- `{"provider":"google","model":"gemini-embedding-001"}`

The decision model accepts only:

- Jev: `{"provider":"typesafe","model":"jev-<major>.<minor>.<patch>"}`, optionally with the two cutoffs. The model
  must be a `decision` entry of the active catalog under the `typesafe` provider.
- Laya: exactly `provider`, `endpoint`, `model`, `maxTokens`, `headMaxTokens`, optionally with the two cutoffs.
  Provider is `laya`, model is `multilingual`, `maxTokens` is an integer from 1 to 8192, `headMaxTokens` is an
  integer from 1 to 8191 and must be less than `maxTokens`. The endpoint must be an HTTP(S) `/v1/systemone` URL on
  `127.0.0.1` or `[::1]`, without credentials, query or fragment. Switching to Laya in the settings screen writes
  `http://127.0.0.1:8000/v1/systemone`, `8192` and `192`.

The thresholds default differently: with Jev an absent cutoff acts as 0.5; with Laya both cutoffs are required, and
while one is absent per-message recall stays off and the session says which cutoff is missing.

There is no `schemaVersion`, secret field or consent setting. Credentials come from OpenCode's providers and the
environment, never from this file.

## Vault and project rules

- A project is the registered one whose `folder` contains the working folder; when several contain it, the most
  specific folder wins. With no match only the global vault is used, and a project-scoped tool refuses.
- Names are unique ignoring case. Folders are unique after normalization. The path is first normalized with the
  platform's own rules: on Windows `/` and `\` both separate segments and `.`, `..` and duplicate separators are
  collapsed, while on Linux and macOS only `/` does, so `\` is not treated as a separator at that step. Then every
  `\` is read as `/`, trailing separators are dropped, and case is ignored on Windows and macOS while it matters on
  Linux. `~` is not expanded, so each path must be absolute as written.
- Two vaults may not be equal, inside one another or contain one another.
- Neither `config.json` nor `index/` may be inside a vault, and `index/` may not contain a vault.
- Vaults are compared through their real paths, so a vault reached through a symlinked ancestor is checked as its
  target.

The configuration is invalid when any rule above fails.

## Reading, repair and publication

- No file means memory is unconfigured: `/memory-setup` starts the first setup and the tools refuse.
- An invalid file yields one problem message plus the settings that could be kept: `global`, `projects`, `memoryAgent`,
  `embeddings` and `decisionModel` are kept only when valid as a whole; `limits`, `observer`, `consolidator`,
  `compaction` and `context` are kept with the defaults above for the fields they do not supply. The observer group is
  kept only with a valid model, and the consolidator falls back to the observer's model.
- A file that is not valid JSON reports that and keeps nothing; replacing it needs the confirmation the setup asks
  for.
- Publication validates again, including the real paths of the vaults, and refuses if the file on disk is no longer
  the revision that was read (`Configuration changed on disk`). Writes go through an exclusive `config.json.lock`
  file beside the config, and the file is written as two-space JSON with a trailing newline.
- Repointing a vault copies, moves and deletes nothing.

## Old configs

A read accepts these earlier shapes and returns the current one:

- A file with `capture` and no `observer` reads as `observer` with `capture.model` and the observer defaults, and gets
  the `compaction` group the capture file lacked.
- A file with no `consolidator` reads with the observer's model as the consolidator's and the consolidator defaults.
- `compaction.atContextTokens` is accepted and dropped.
- `limits.maxNotesPerFolder` is accepted and dropped.

A file with both `capture` and `observer` is refused (`capture is not a known field with observer`). Nothing is
rewritten until the settings screen saves.

## `/memory-setup`

With no file, or an invalid one, it runs the first setup:

1. It shows the problems when the file is invalid.
2. It asks for the observer model, which also becomes the consolidator model, then for the memory agent model. Each
   answer comes from OpenCode's chat models sorted by price, and any `provider/id` can be typed. With no chat model in
   the catalog and none in the file, it writes nothing and asks you to connect a model.
3. It asks whether to create a new global vault or attach an existing folder, then for the absolute path. Create
   refuses a folder that already has files; attach refuses a missing folder.
4. It shows that conversation and imports go to the selected chat models, that Jev sends messages and candidate notes
   to TypeSafe and that local embeddings download model files from Hugging Face, and it asks to save. A file that is
   not valid JSON is replaced only when this confirmation is accepted.
5. It writes the file with every key, prepares the vault and writes the missing vault assets.

With a valid file it opens the settings screen: one line per setting (`global.vault`, `limits.*`, `observer.*`,
`compaction.mapTokens`, `consolidator.*`, `memoryAgent.model`, `context.budgetChars`, `embeddings`,
`decisionModel.*` and, with Laya, `decisionModel.endpoint`, `maxTokens` and `headMaxTokens`), plus `Projects`. Each
line shows its current value; `none` clears a cutoff; changing `global.vault` asks for create or attach as in the first
setup. `Projects` repoints a registration to another vault or removes the registration from the file. A value the
schema refuses is not written and the command fails with the reason.

Questions are published as OpenCode question forms. The terminal part and the desktop part answer each form through
their own dialog, which closes after two minutes without an answer; without them the form waits for a direct answer.

## `/memory-init`

It registers the working folder as a project. With no config it refuses with `Run /memory-setup first`; an invalid file
fails with its validation error. It asks for the name, defaulting to the folder name, and for an absolute vault path,
then creates the vault when it is missing, writes its assets and publishes. In an already registered folder the name
stays and only the vault is repointed; the previous vault is left as it is. The questions use the same dialogs as
`/memory-setup`.

## Vault assets

Both commands, and every note write, refresh the vault assets: `index.md` in the root and in each note folder, a
template `_templates/<type>.md` for each of the twelve note types, and `Memory.base`. Templates and `Memory.base` are
written only when absent. A folder index is rewritten only when the file still matches the revision recorded in the
index, so a hand-edited index is left alone.

## Not connected

The `openai` and `google` embeddings pairs are accepted by the schema, and nothing uses them: `memory_search` refuses
with `Embeddings provider <name> is not connected; no provider was substituted`. Per-message recall catches that
refusal and answers with the notice `Memory recall is unavailable; no alternate decision or embeddings model was used.`,
and `/memory-doctor` reports `not connected to search runtime`. Only the local E5 model produces vectors.

`memoryAgent.model` is stored, shown in the settings screen and checked by `/memory-doctor`, and no memory operation
calls it.
