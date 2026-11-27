# Config

One local JSON file on the machine, outside the vaults (`~/.config/opencode/opencode-obsidian-memory/config.json`,
honouring `$OPENCODE_CONFIG_DIR` and `$XDG_CONFIG_HOME`). `/memory-setup` and `/memory-init` write it. A setting is
changed in the `/memory-setup` screen; nobody has to edit the file by hand. Reading the file never executes a model,
downloads anything or looks up a credential.

## Complete format

Every key below is required. The chat model references in this example are placeholders: `/memory-setup` writes the
ones you choose. They are not built-in defaults.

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
  "compaction": { "atContextTokens": 150000, "mapTokens": 2000 },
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

A chat model reference is exactly `{provider, id}`, the pair OpenCode's catalog uses (for example
`{"provider": "omniroute", "id": "cc/claude-haiku-5-5"}`).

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
| `compaction.atContextTokens` | Positive integer: context tokens at which memory compacts the session | 150000 |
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
| `decisionModel.gateThreshold` | Optional number from 0 to 1: memory is searched when the gate probability is above it | Jev 0.5; Laya none |
| `decisionModel.relevanceThreshold` | Optional number from 0 to 1: a note is kept when its probability is at least this | Jev 0.5; Laya none |

The context budget limits the relevant notes added to a message; Don't forget notes load in full outside it. How much
conversation stays word for word after a compaction is **not** in this file: it is OpenCode's `compaction.keep.tokens`
(15000 when no OpenCode config file sets it).

Embeddings allow only these closed provider/model pairs, with no other fields:

- `{"provider":"local","model":"Xenova/multilingual-e5-small"}`
- `{"provider":"openai","model":"text-embedding-3-small"}`
- `{"provider":"google","model":"gemini-embedding-001"}`

Decision settings allow only:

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

## When the observer, compaction and the consolidator run

- **Observer.** It runs each time a step or an execution ends. It cuts the conversation not observed yet into chunks of
  about `observer.chunkTokens` tokens and starts up to `observer.concurrency` observers at a time; at the live end of
  the session it waits for a full chunk. Each observer sends its chunk to `observer.model` at `observer.thinking` and saves
  the dated observations in the session, not in a vault. A failed chunk is tried again a minute or more later. The
  status line shows `memory: observing`.
- **Trigger.** When the context reaches `compaction.atContextTokens`, the conversation since the last compaction is at
  least `observer.chunkTokens` tokens long and there are observations to use, memory asks OpenCode to compact the
  session. After a failed attempt it waits until the conversation since the last compaction gets shorter, or longer by
  at least `observer.chunkTokens`.
- **Compaction.** On every compaction (this trigger and OpenCode's own) memory observes the history that would be cut,
  keeps the conversation word for word up to OpenCode's `compaction.keep.tokens`, and replaces the older part with the
  compaction block: the journey, the work state, the memory map and `## Observations`. The memory map fits in
  `compaction.mapTokens` tokens and lists each note's path, type and Don't forget mark. With no fully observed part
  yet, OpenCode compacts on its own and the session says so; if memory cannot build the block, OpenCode compacts on its
  own and the cause is shown.
- **Consolidator.** After the observers, one run at a time. When the not-yet-consolidated observations hold
  `consolidator.atPoolTokens` tokens or more, it keeps the newest up to `consolidator.poolTargetTokens` (the newest is
  always kept) and turns the older ones into notes in the global or the project vault, through the same rules as the
  memory tools and with no approval step. It also writes the journey and the work state, which stay in the session.
  The status line shows `memory: consolidating`.
- **Without a config file.** The cycle runs with the session's chat model and the defaults above. No vault is read or
  written and no memory map is added; `memory_search`, `memory_get` and the other tools refuse until `/memory-setup`.

Every model call that needs a system prompt or a reasoning level runs in a helper session that shows in the session
list while it runs (see the README).

## Running the decision model

Jev and Laya are classifiers: they answer typed questions with a yes/no probability. They never search and never
generate text. For each user message:

1. **Gate:** "does this message need stored memory?" Below the gate cutoff, nothing is added.
2. **Relevance:** otherwise memory searches the global vault and the project vault when registered, reads the hits and
   excludes Don't forget notes and notes already loaded. The decision model scores each candidate; the notes at or
   above the relevance cutoff are added after your message, best first, within `context.budgetChars`.

A note that cannot be scored is dropped on its own and the session says once how many of how many could not be scored.
If the decision model is unavailable, nothing is added for that message, the session says so once, and no other model
takes its place. Cutoffs set in `/memory-setup` override the default for their provider.

| | Gate | Relevance | Source |
|---|---|---|---|
| Jev | 0.5 | 0.5 | TypeSafe's documented starting point; 1.14.0's own cutoffs were not re-measured |
| Laya | none | none | the measurement does not support a default (see [decision-thresholds.md](decision-thresholds.md)) |

With a Laya config and no cutoffs, per-message memory is off and each session says which cutoff is missing.
`/memory-doctor` lists both cutoffs and where each comes from (config, TypeSafe starting value or missing). For Laya it
makes one real call to the endpoint with the real gate question; for Jev it checks the catalog and the key without a
live call.

## Commands

`/memory-setup` and `/memory-init` are the two commands that write the file. Each question goes to the client's own
dialog (the terminal part or the desktop part) and, with no own part or no answer within two minutes, to OpenCode's
question form. Vaults are never copied, moved or deleted.

`/memory-setup` has two modes. With no config, or an invalid one, it runs the first setup and writes the config with
every key. Once the config is valid, it opens the settings screen.

**First setup and repair:**

- If the file has problems, it lists them, says whether the file will be replaced (not valid JSON), and asks to
  continue.
- It asks for the chat model of the observer and the consolidator (one answer fills both) and the chat model of the
  memory agent, each from OpenCode's available chat models with their price. The list is sorted by price; the model in
  use comes first for the observer, and on a repair the model already in the file does. An empty answer or Escape keeps
  the marked one. With no chat model available and none in the file, setup is refused.
- It asks to create a new vault or attach an existing folder, and for the vault path. Create refuses a folder that
  already has files; attach refuses a missing folder.
- It shows the warnings below, then writes.

**Settings screen (valid config):** one line per setting with its current value; Done or Escape leaves. The lines are:
`Observer model`, `Observer thinking`, `Observe every` (chunk tokens), `Observers at a time`, `Compact at` (context
tokens), `Memory map` (tokens), `Consolidator model`, `Consolidator thinking`, `Consolidate at` (pool tokens), `Pool
after consolidating`, `Journey size`, `Memory agent model`, `Decision model` (Jev or Laya with its endpoint), `Gate
cutoff`, `Relevance cutoff` (`none` clears), `Embeddings`, `Context budget`, `Max note body`, `Max statement`, `Global
vault`, `Projects` (change a project's vault, or remove it from the config; nothing is deleted). Switching to Jev drops
the cutoffs and starts from 0.5/0.5; switching to Laya keeps none. Choosing Jev or a remote embeddings provider shows
its warning. A value the schema refuses is not written and the reason is shown.

`/memory-init` registers the working folder as a project: with no valid setup it refuses and offers `/memory-setup`;
the name defaults to the folder name and must be unique ignoring case; the vault is created, with `_templates/`, when
missing. In an already registered folder the name stays and only the vault is repointed; the old vault is left as it
was.

Vaults must not be equal to, inside or contain another registered vault, and the config and the index must stay outside
them. A config that breaks either rule is invalid.

## Strict reading and repair

- Every key is always written, defaults included. Missing, invalid or unknown fields at any level invalidate the whole
  file (`not a known field`, `must have required properties …`). Reading returns all actionable problems, not a partial
  config.
- No file means memory is not configured.
- Repair is separate from reading: it keeps independently valid settings and names each missing key and each value that
  could not be kept. A file that is not valid JSON is replaced only after the user confirms.
- Publication validates again and checks that the file on disk is still the snapshot that was read; a file changed
  meanwhile is not overwritten.
- Repointing a vault does not copy, move or delete the old one.

**Old configs.** A file that still has a `capture` group and no `observer` group is read as if it had the new groups
(`observer` gets `capture.model` and the observer defaults, `compaction` is added, `capture` is dropped) and a file with
an `observer` group and no `consolidator` group is read with the observer's model as the consolidator's. A leftover
`limits.maxNotesPerFolder` is ignored. The file is not rewritten until the settings screen saves.

## Warnings

`/memory-setup` shows one warning before writing, a line for each that applies: the observer, the consolidator and the
memory agent send conversation and note content to the chosen chat models (always); TypeSafe receives your messages and
candidate notes when Jev is selected; remote embeddings providers receive note content, **secrets included**, and
queries. The warning is plain: nothing is asked.

## Which project a folder belongs to

The project is the registered one whose folder contains the working folder.

| OpenCode runs in | Project |
|---|---|
| `D:/Projects/loja` | `loja` (exact folder) |
| `D:/Projects/loja/src/api` | `loja` (inside it) |
| `D:/Projects/loja/admin/src` | `loja-admin`, when it is registered too: the most specific folder wins |
| `d:\projects\LOJA\` | `loja`: case, separators and a trailing separator do not matter (except on Linux, where case does) |
| `D:/Projects/lojas` | none: starting with the same letters is not being inside |

With no project, only the global vault is used; a project tool call in that folder is refused.
