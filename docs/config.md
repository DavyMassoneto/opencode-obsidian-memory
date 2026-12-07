# Configuration

One local JSON file outside the vaults (`~/.config/opencode/opencode-obsidian-memory/config.json`, honouring
`$OPENCODE_CONFIG_DIR` and `$XDG_CONFIG_HOME`). `/memory-setup` and `/memory-init` write it and the `/memory-setup`
screen changes every value. Reading the file never executes a model, downloads anything or looks up a credential.

Without a config file, no note is read from or written to a vault, no memory map is added, and `memory_search`,
`memory_get` and the other tools refuse until `/memory-setup`. This does not disable OpenCode's own compaction. How the
observer, the consolidator and compaction run is in [How it works](../README.md#how-it-works).

## Complete format

Every key below is required except `decisionModel.gateThreshold` and `decisionModel.relevanceThreshold`. The chat model
references in this example are placeholders: `/memory-setup` writes the ones you choose. They are not built-in defaults.

```json
{
  "global": { "vault": "C:/Users/me/OneDrive/Obsidian/Global memory" },
  "projects": [
    { "name": "loja", "folder": "D:/Projects/loja", "vault": "C:/Users/me/OneDrive/Obsidian/loja" }
  ],
  "limits": { "maxBodyChars": 1000, "maxStatementChars": 100 },
  "observer": {
    "model": { "provider": "selected-provider", "id": "selected-model" },
    "thinking": "low",
    "chunkTokens": 10000,
    "concurrency": 4
  },
  "compaction": { "mapTokens": 2000 },
  "consolidator": {
    "model": { "provider": "selected-provider", "id": "selected-model" },
    "thinking": "medium",
    "atPoolTokens": 15000,
    "poolTargetTokens": 10000,
    "journeyTokens": 1000
  },
  "memoryAgent": { "model": { "provider": "selected-provider", "id": "selected-model" } },
  "context": { "budgetChars": 12000 },
  "embeddings": { "provider": "local", "model": "Xenova/multilingual-e5-small" },
  "decisionModel": { "provider": "typesafe", "model": "jev-1.14.0" }
}
```

A chat model reference is exactly `{provider, id}`, the pair OpenCode's catalog uses.

## Settings and setup defaults

| Setting | Required value | Setup default |
|---|---|---|
| `global.vault` | Absolute vault folder path | User selection; never invented |
| `projects` | Array of `{name, folder, vault}` registrations | Empty array |
| `projects[].name` | Nonblank string, unique ignoring case | User selection; `/memory-init` suggests the folder name |
| `projects[].folder` | Absolute working-folder path, unique per platform path comparison | The folder `/memory-init` runs in |
| `projects[].vault` | Absolute vault folder path | User selection |
| `limits.maxBodyChars` | Positive integer | 1000 |
| `limits.maxStatementChars` | Positive integer | 100 |
| `observer.model` | `{provider, id}`, both nonblank | The chat model chosen in `/memory-setup` |
| `observer.thinking` | `off`, `minimal`, `low`, `medium`, `high`, `xhigh` or `max` | `low` |
| `observer.chunkTokens` | Positive integer: tokens of conversation in one observed chunk | 10000 |
| `observer.concurrency` | Positive integer: observers that run at the same time | 4 |
| `compaction.mapTokens` | Positive integer: token budget of the memory map | 2000 |
| `consolidator.model` | `{provider, id}`, both nonblank | The observer model chosen in `/memory-setup` |
| `consolidator.thinking` | A thinking level, as for the observer | `medium` |
| `consolidator.atPoolTokens` | Positive integer: tokens of observations in the session at which the consolidator runs | 15000 |
| `consolidator.poolTargetTokens` | Positive integer: tokens of the newest observations left after it runs | 10000 |
| `consolidator.journeyTokens` | Positive integer: size of the journey; older segments are shortened past it | 1000 |
| `memoryAgent.model` | `{provider, id}`, both nonblank | Chosen in `/memory-setup` from OpenCode's chat models sorted by price |
| `context.budgetChars` | Positive integer: characters of relevant notes added to a message | 12000 |
| `embeddings` | One exact alternative below | Local multilingual E5 |
| `decisionModel` | One exact alternative below | Jev (`typesafe`, `jev-1.14.0`) |
| `decisionModel.gateThreshold` | Optional number from 0 to 1: memory is searched when the gate probability is strictly above it | Jev 0.5; Laya none |
| `decisionModel.relevanceThreshold` | Optional number from 0 to 1: a note is kept when its probability is at least this | Jev 0.5; Laya none |

The context budget limits the relevant notes added to a message; Don't forget notes load in full outside it. The
word-for-word budget after a compaction is OpenCode's, not this file's ([Compaction](../README.md#compaction)).

## Embeddings

Only these closed provider/model pairs, with no other fields:

- `{"provider":"local","model":"Xenova/multilingual-e5-small"}`
- `{"provider":"openai","model":"text-embedding-3-small"}`
- `{"provider":"google","model":"gemini-embedding-001"}`

The local pair is the setup default. The two remote pairs are accepted by the config and listed in `/memory-setup` but
not wired into the search runtime yet (`src/opencode/semantic/constants.ts`); [Privacy](../README.md#privacy) says what
they would receive.

## Decision models

One of two closed providers, with no other fields:

- Jev: `{"provider":"typesafe","model":"jev-<major>.<minor>.<patch>"}`, optionally `gateThreshold` and
  `relevanceThreshold`. No endpoint or token-limit fields. The model comes from OpenCode's catalog: the provider entry
  in `opencode.jsonc` is in the [README](../README.md#jev).
- Laya: exactly `provider`, `endpoint`, `model`, `maxTokens`, `headMaxTokens`, and optionally `gateThreshold` and
  `relevanceThreshold`. Provider is `laya`, model is `multilingual`. `maxTokens` is an integer from 1 to 8192;
  `headMaxTokens` is an integer from 1 to 8191 and must be less than `maxTokens`. The endpoint must be a loopback
  HTTP(S) `/v1/systemone` URL without credentials, query or fragment (`localhost` is not accepted); the setup default is
  `http://127.0.0.1:8000/v1/systemone`.

There is no `schemaVersion`, secret field, provider options bag or consent setting. Credentials come from OpenCode and
the environment, never from this file.

Jev and Laya are classifiers: they answer typed questions with a yes/no probability and never search or generate text.
For each user message the gate asks "does this message need stored memory?" and memory searches only when the gate
probability is strictly above `gateThreshold`. It then searches the global vault and the project vault when registered,
reads the hits and excludes Don't forget notes and notes already loaded; the decision model scores each candidate and
the notes whose probability is at least `relevanceThreshold` are added after your message, best first, within
`context.budgetChars`.

An unscorable note is dropped with one session notice of how many could not be scored; an unavailable decision model
adds nothing, and no other model replaces it. `/memory-setup` cutoffs override the default.

| | Gate | Relevance | Source |
|---|---|---|---|
| Jev | 0.5 | 0.5 | TypeSafe's documented starting point; 1.14.0's own cutoffs were not re-measured |
| Laya | none | none | no default is supported by the measurement (see [laya-evaluation.md](laya-evaluation.md)) |

With a Laya config and no cutoffs, per-message memory is off and each session says which cutoff is missing. Switching to
Jev drops the cutoffs and starts from 0.5/0.5; switching to Laya keeps none.

## Setup and repair

`/memory-setup` and `/memory-init` are the two commands that write the file; [Commands](../README.md#commands) lists the
rest. Questions go to the client's own dialog and, with none or no answer within two minutes, to OpenCode's question
form. Vaults are never copied, moved or deleted. With no config, or an invalid one, `/memory-setup` lists the problems
(saying whether the file will be replaced when it is not valid JSON), writes the config with every key, and:

- Asks for the observer and consolidator chat model (one answer fills both) and the memory-agent model, from OpenCode's
  available chat models with their price; the model in use comes first, an empty answer or Escape keeps it, and with no
  chat model available and none in the file setup is refused.
- Asks to create a vault (refuses a folder that already has files) or attach one (refuses a missing folder), shows the
  warnings ([Privacy](../README.md#privacy)) and writes.

Once valid, the settings screen shows one line per setting and Done or Escape leaves; a refused value is not written,
`none` clears a cutoff, and `Projects` repoints or removes a project without deleting anything.

## Projects

`/memory-init` registers the working folder as a project: without a valid setup it refuses and offers `/memory-setup`;
the name defaults to the folder name, unique ignoring case; the vault is created, with `_templates/`, when missing. An
already registered folder keeps its name and only the vault is repointed; the old vault is left as it was.

Vaults must not be equal to, inside or contain another registered vault, and the config and the index must stay outside
them; a config that breaks either rule is invalid. The project is the registered one whose folder contains the working
folder.

| OpenCode runs in | Project |
|---|---|
| `D:/Projects/loja` | `loja` (exact folder) |
| `D:/Projects/loja/src/api` | `loja` (inside it) |
| `D:/Projects/loja/admin/src` | `loja-admin`, when it is registered too: the most specific folder wins |
| `d:\projects\LOJA\` | `loja`: case, separators and a trailing separator do not matter (except on Linux, where case does) |
| `D:/Projects/lojas` | none: starting with the same letters is not being inside |

With no project, only the global vault is used; a project tool call in that folder is refused.

## Strict reading and repair

- Every key is always written, defaults included. Missing, invalid or unknown fields at any level invalidate the whole
  file (`not a known field`, `must have required properties …`). Reading returns all actionable problems, not a partial
  config.
- No file means memory is not configured.
- Repair is separate from reading: it keeps independently valid settings and names each missing key and each value that
  could not be kept. A file that is not valid JSON is replaced only after the user confirms.
- Publication validates again and checks that the file on disk is still the snapshot that was read; a file changed
  meanwhile is not overwritten, and repointing a vault does not copy, move or delete the old one.

**Old configs.** A file with a `capture` group and no `observer` group is read as if it had the new groups (`observer`
gets `capture.model` and the observer defaults, `compaction` is added, `capture` is dropped); a file with an `observer`
group and no `consolidator` group gets the observer's model as the consolidator's. A leftover `limits.maxNotesPerFolder`
or `compaction.atContextTokens` is ignored, and the file is not rewritten until the settings screen saves.
