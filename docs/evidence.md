# Reconstruction evidence

All paths below are in `.worktrees/rewrite-from-zero-7tvzl2jc`.

Development profile: `/private/var/folders/fv/ygnc_3lj08jd9t02_zbyrrnw0000gn/T/opencode/rewrite-7tvzl2jc`.
The npm user/global configuration paths are separate, nonexistent files under its `config/`; npm cache and HOME use this profile. Registry lookup returned `https://registry.npmjs.org/`. No remote publication or credential access occurred.

Commands use `HOME=<profile>/home TMPDIR=<profile>/tmp`. Disk tests create and remove their own `memory-vault-*` folders beneath this TMPDIR. No model, host service, database or user vault participates in these local tests.

| Time | Command | Measured result |
|---|---|---|
| 21:33:08 | `vitest run tests/domain/note.test.ts` | 12 failed, 3 passed; unsafe paths were accepted |
| 21:33:23 | `vitest run tests/domain/note.test.ts` | 13 failed, 3 passed; dated archive/replacement metadata was also rejected |
| 21:34:08 | `vitest run` | domain 16 passed; vault 5 failed, demonstrating missing parent creation, overwrite, stale-update, traversal and symlink defects |
| 21:34:33 | `vitest run` | 21 passed; subsequent `tsc --noEmit` reported the test's widened boolean type |
| 21:35:01 | `vitest run tests/services/vault.test.ts` | 2 failed, 5 passed; two concurrent updates both succeeded and identity mutation was accepted |
| 21:35:31 | `vitest run; tsc --noEmit` | 23 passed, 2 files; typecheck exited successfully |

The first run discovered ancestor Vitest configuration. A local `vitest.config.ts` now explicitly selects only this worktree's tests; subsequent outputs have no inherited unit project label.

The verified scope at 21:35:31 is Markdown parsing/serialization and local create/read/update, with stale snapshot checks, exclusive creation, cooperative update locking and basic path/symlink guards. This is not evidence of an operational OpenCode plugin or of completion of the product.

## Subsequent measured slices

| Time | Command | Measured result |
|---|---|---|
| 21:36:42 | `vitest run tests/services/vault.test.ts` | 3 failed, 7 passed: archive omitted its date, overwrote a destination and removed a changed original |
| 21:37:03 | `vitest run; tsc --noEmit` | 26 passed; typecheck successful |
| 21:38:12 | `vitest run tests/domain/config.test.ts` | 10 failed: path-component selection, nested project priority, Windows paths, vault overlap, duplicates and Laya boundaries |
| 21:38:45 | `vitest run; tsc --noEmit` | 36 passed; typecheck successful |
| 21:39:12 | `vitest run tests/domain/config.test.ts` | 2 failed, 10 passed: documented migrations not accepted |
| 21:39:57 | `vitest run tests/services/config.test.ts tests/domain/config.test.ts` | migrations 12 passed; publication 2 failed, 1 passed: stale and absent snapshots were overwritten |
| 21:41:15 | `vitest run; tsc --noEmit` | 42 passed, 1 failed: overlong add was accepted |
| 21:41:53 | `vitest run tests/usecases/notes.test.ts` | overlong add rejected; update still accepted |
| 21:42:03 | `vitest run tests/usecases/notes.test.ts` | add/update rejected; succeed still accepted |
| 21:45:32 | `vitest run; tsc --noEmit` | 43 passed; typecheck successful |
| 22:03:48 | `node scripts/develop.mjs npm run test:e2e -- tests/e2e/notes.e2e.test.ts` | 1 passed in 11.40 s; actual host metadata reported all six memory tools completed; archived Markdown checked on disk |
| 22:04:53 | `node scripts/develop.mjs npm test -- tests/scripts/develop.test.ts` | 1 failed: a redirected profile created `home` in its symlink target before refusing |
| 22:05:17 | same targeted command | 1 passed; target remained empty |
| 22:06:35 | `node scripts/develop.mjs npm test -- tests/domain/guard.test.ts` | 2 failed, 1 passed: shell strings and relative paths were not recognized |
| 22:07:33 | targeted domain guard and memory usecase tests | domain 3 passed; usecase 1 failed, 2 passed: symlink alias bypassed protection |
| 22:08:27 | `node scripts/develop.mjs npm run test:e2e -- tests/e2e/guard.e2e.test.ts` | 1 failed: the real host `read` call completed instead of returning error |
| 22:08:54 | `node scripts/develop.mjs npm test` and `npm run build` through the launcher | 48 passed in 7 files; build successful |
| 22:09:01 | targeted guard e2e command | 1 passed in 5.75 s: real host metadata reported `read` error; note remained on disk |

The e2e harness initially failed authentication. It now uses the SDK's `Service.discover` and `Service.headers` with the child server's private registration file. The service itself creates its temporary local authentication material; provider credentials are passed only through the child's environment.

The plugin list was measured empty before prompt admission, even after session creation and command listing. Prompt admission loaded the package; the scenario now checks the server's plugin list after that admission.

A first real model request returned `provider.auth`, HTTP 401, `AUTH_002`: the pre-existing key setting was a file reference, not the credential itself. Resolving that reference read-only in memory allowed the subsequent real model calls to complete.

OpenCode's real Code Mode stores nested calls in `metadata.toolCalls`, with `tool` and `status`; the harness validates that precise projection instead of pretending the outer `execute` is a direct memory call. Temporary startup diagnostics were removed.

## Latest full validation

At 22:11:04, the isolated launcher ran installation, `npm run typecheck`, `npm test`, and `npm run build`. Installation reported `up to date in 428ms`; typecheck and build exited successfully; all 48 offline tests passed in 7 files, duration 1.02 s.

At 22:11:11, the full current `npm run test:e2e` ran both scenarios serially, without skips or bail. Both failed. The lifecycle scenario recorded a real assistant error: `provider.auth`, HTTP 401, `AUTH_002`, `Invalid API key`, correlation `0e6c4448-24e3-4bca-adb8-3791e7a2e20c`. No memory call completed in the guard scenario.

A separate read-only request to the configured OmniRoute `/models` endpoint, resolving the configured credential file reference directly in memory, also returned HTTP 401. This separates the current credential rejection from the earlier harness projection/readiness problems. No credential or server setting was changed, no alternate model was substituted, and the failing tests remain enabled.

Current end-to-end revalidation needs a valid `OMNIROUTE_API_KEY` for the configured endpoint. Earlier successful targeted runs remain evidence only of those earlier runs, not a green final suite. The README lists the substantial product capabilities not yet rebuilt.

## Offline continuation

No further credential probe, model call or model e2e was made during this continuation.

| Time | Target | Measured red/green result |
|---|---|---|
| 22:14:53 | `npm test -- tests/usecases/notes.test.ts` through the isolated launcher | 2 failed, 3 passed: generated Obsidian assets were absent |
| 22:16:50 | same target, then typecheck | 5 passed; root/nested memory_get indexes, 12 templates, Memory.base and preservation of user edits; typecheck successful |
| 22:19:01 | notes usecases and configuration service | 4 failed, 8 passed: shell workdir bypass, hidden index.md note, physical vault alias overlap and config-directory alias |
| 22:20:04 | same target, then typecheck | 12 passed; typecheck successful; index traversal was separately refused by the existing folder-index implementation |
| 22:21:09 | replacement usecases | 4 failed: preexisting archive changed the active predecessor, and successor write locks did not interrupt publication |
| 22:22:22 | same target | 2 passed, 2 failed: journal CAS serialized property ordering differently from its stored normalized schema |
| 22:22:38 | same target | 4 passed: partial publication/resume across a new usecase instance, completed retry, changed original and divergent archive |
| 22:23:42 | full offline test suite, typecheck and build | 58 passed in 8 files, 1.49 s; typecheck/build successful |

Indexes now use a real on-disk SQLite FTS5 database outside the vault, also retaining fingerprints of generated assets and a typed replacement publication journal. A preexisting archive is rejected before successor creation; a pending operation reuses only publications recorded after its own successful exclusive write and rechecks their exact hashes. Its original is not modified before archival/successor publication and is removed only after another original-snapshot check.

| Time | Target | Measured red/green result |
|---|---|---|
| 22:28:10 | notes usecases | 1 failed, 6 passed: a command substitution inside printf bypassed relative-path inspection |
| 22:28:48 | notes usecases after shell fix | substitution/redirection checks passed; 1 failed, 7 passed: deleting a tracked generated index caused ENOENT instead of reconstruction |
| 22:30:28 | conversation domain contracts | 5 failed: IDs alone counted as coverage, literal/foreign citations were accepted, assistant/file/synthetic authorship could be promoted, incomplete continuation succeeded |
| 22:31:13 | conversation, notes, config and replacement targets | 24 passed, 4 files; includes deleted-index rebuild and physical index symlink checks |
| 22:32:58 | session ledger and session usecases | 2 passed, 1 failed: a stale SQLite writer overwrote the committed session |
| 22:33:48 | same targets plus conversation | stale writer rejected; 2 failures showed receipt identity omitted authorship/origin and property ordering falsely changed source identity |
| 22:34:44 | same targets | previous defects passed; 2 failures showed original system instructions were omitted and empty checkpoints were accepted |
| 22:35:07 | full offline suite, typecheck, build | 72 passed, 11 files, 1.81 s; typecheck/build successful |

The conversation tests exercise parsing and deterministic lifecycle rules, not an emulated observer/model. JSON contract inputs are validated against real source text and provenance; successful records are assigned IDs/timestamps by the real clock service. SQLite files are reopened and their final state is checked. Incomplete coverage cannot save a checkpoint or consume observations/advance journey. The host observer/consolidator/compaction adapters are still not connected, and none of these local results claims successful live inference.

## Commands, export and package continuation

The launcher now prints the profile named `rewrite-from-zero-7tvzl2jc`. Each host scenario prints its own HOME/config/project/vault paths before publication, uses `OPENCODE_DB=:memory:` and says `remote: none; no provider credentials resolved`. No new inference request or credential probe was run in this continuation.

| Time | Command through `node scripts/develop.mjs` | Measured result |
|---|---|---|
| 22:57:56 | `npm test -- tests/usecases/export.test.ts` | 2 passed: original CRLF bytes, archives/templates/base, project vault and exclusive destination publication |
| 23:01:33 | `npm test -- tests/domain/settings.test.ts` | 1 passed after the earlier failure reproduced resetting Jev version/cutoffs when selecting the same provider |
| 23:08:22 | `npm test` | 81 passed in 14 files, 2.52 s |
| 23:08:29 | `npm run test:host` | 1 passed, 1.86 s: setup/settings, init, doctor blank repair, ZIP export and configuration repair through real native forms; no assistant messages or pending inbox items |
| 23:11:33 | targeted real TUI scenario | Failed reading the expected ZIP: Ctrl+A moved to the start without removing the existing default |
| 23:11:53 | same TUI scenario with Ctrl+A/Ctrl+K | 1 passed, 1.96 s: real terminal dialogs published a ZIP whose original CRLF bytes were checked on disk |
| 23:12:49 | export usecases | 4 passed: includes a destination symlink with spaces and refusal of directory symlinks before destination creation |
| 23:16:08 | `npm run test:e2e -- tests/e2e/package.e2e.test.ts` | 1 passed, 21.61 s: actual `npm pack`, isolated npm installation, actual host plugin list and settings publication; installed TUI JavaScript and GUI bundle present |
| 23:19:28 | `npm test`, then `npm run typecheck` | 84 passed in 14 files, 3.32 s; typecheck successful |
| 23:19:34 | `npm run test:host` | 3 passed in 3 files, 22.02 s: commands, real pseudo-terminal and installed package, serially and without inference |

The terminal test uses node-pty, not a fake renderer or plugin context, and opens no terminal window. On macOS its helper restores the execute permission missing from node-pty 1.1.0's published `spawn-helper`. Command integration does not prove live observer, consolidation, recall or compaction. At the packaging checkpoint, GUI typecheck/build/package inclusion did not prove a working desktop dialog. The installed desktop inspected read-only is 2.4.5, while this reconstruction targets 2.4.1; that installed application was not launched and no user window or shared profile was changed.

## Actual desktop continuation

The Docker daemon reported `name=colima arch=aarch64`; the test image downloads the official Desktop 2.4.1 ARM64 Debian release and checks SHA-256 `6dafc478525be25e6b42e8391475fe61e4335059c70352ef8465a6e777ad274d`, published by the GitHub release API. The created test containers reported `mounts=[] ports={}` before launch. HOME, OpenCode configuration, desktop storage, vault and the in-memory host database are all inside `/profile` of that new container.

The actual packaged application, not an emulated browser context, was driven through `/memory-export`. Its own folder and filename dialogs and its own completion selector were captured on its private Xvfb display. The final disk/API assertion returned:

```text
PASS: OpenCode Desktop 2.4.1 own dialogs exported exact CRLF bytes; 1 session, 0 assistant messages, 0 pending forms.
```

The repeatable driver uses real XDamage screen-change events and OCR, not sleeps, polling, a fake renderer or a model. Initial harness failures exposed missing XDamage version negotiation, class-identity comparison of extension events, and insufficient OCR contrast; the driver was corrected in place. Selecting the event's actual extension number and contrast-normalizing the real screenshot allowed the whole scripted scenario to pass. The two exploratory containers were then removed by their exact owned names.

`scripts/desktop-test.mjs` adds a fresh-container runner with external network disabled after the image build. Its first isolated invocation failed before launching an application because the isolated HOME did not contain the user's Docker context (`/var/run/docker.sock` was absent). The launcher now accepts the explicit, read-only-discovered `DOCKER_HOST` socket; it does not copy Docker configuration or credentials.

The complete rerun through the isolated launcher with that explicit socket succeeded. It built the image, verified that the fresh container had no mounts and network mode `none`, launched the actual release, drove all three dialogs, printed the PASS line above and removed its own container in `finally`.

## Import contract foundation

At 23:28:39, `npm test -- tests/services/import-source.test.ts` reported 2 passed and typecheck succeeded. Real nested UTF-8 files retained their original bytes; changed sources, root symlinks and malformed UTF-8 were detected.

At 23:30:25, the import usecase target reported 1 failed, 3 passed: editing an in-memory source page allowed publication of `Invented fact.md`. After binding each page back to the complete historical attachment's provenance, offsets and hashes, the combined source/usecase target at 23:30:44 reported 6 passed in 2 files, duration 467 ms, followed by successful typecheck.

These tests validate proposal contracts and final files on real temporary disk. No model generated a proposal in these tests, and no inference dependency was replaced by a test implementation. The live import adapter and `/memory-import` are still pending.

## Latest local validation

At 23:43:34, the isolated full offline suite reported `Test Files 16 passed (16)` and `Tests 90 passed (90)`, duration 3.64 s. Typecheck exited successfully. The combined server/TUI/GUI build exited successfully and produced the GUI bundle at 64.91 kB.

At 23:43:43, `npm run test:host` reported `Test Files 3 passed (3)` and `Tests 3 passed (3)`, duration 21.35 s. These were the actual commands, actual pseudo-terminal and actual packed/installed package, run serially without inference.

Ownership remains this worktree's single writer. No commit, push or release was made. The reconstruction still lacks the model-driven import command, semantic embeddings/recall, live observer/consolidator and host compaction integration, and release CI. No new provider probe or model request was used to replace those missing acceptance scenarios.

## Hook, recall and model continuation

This section supersedes the pending-implementation lists in the historical checkpoints above.

The new import command, observer/consolidation pipeline and context/compaction coordinator use actual helper sessions, the public SDK hooks, actual HTTP history and typed RPC. Live import, conversational compaction, observer/consolidation and Jev-recall acceptance files remain enabled. They were not executed with the rejected credentials; their remote semantics are not approved.

The attempted shell-only host compaction control exposed that OpenCode's free `opencode/big-pickle` could generate without a configured key. One response was generated in that scenario, not through OmniRoute/Jev. The harness was corrected: the real test-only policy rejects generation, context and model-request hooks; it does not simulate or replace a provider. macOS children additionally use a real external-network-denial sandbox allowing loopback. The replacement control invokes actual generation, observes HTTP 500 and checks that the real generation-denial counter increased without a model-request-counter increase. The empty compaction still returns the real `compaction.unavailable` / `Nothing to compact yet`.

| Time | Command through the isolated launcher | Measured result |
|---|---|---|
| 00:11:31 | context and pipeline offline targets | 4 passed in 2 files |
| 00:23:09 | `npm test`, then typecheck | 99 passed in 20 files; typecheck successful |
| 00:25:13 | `npm run test:model` before implementations | both suites failed because embeddings and semantic modules did not exist |
| 00:25:50 | `npm run test:model` | 2 passed in 14.60 s; actual E5 download, 384-dimensional normalized vectors, cross-language ranking, changed-note refresh and archived-note exclusion |
| 00:27:35 | recall domain target before implementation | failed because the module did not exist |
| 00:28:25 | recall domain/usecase targets | domain 2 passed; usecase failed because its module did not exist |
| 00:30:16 | `npm test` | 102 passed in 22 files, 4.94 s |
| 00:30:39 | controls, commands and TUI e2es | 3 passed in 5.90 s; typecheck/build had succeeded |
| 00:31:56 | real Laya service model target | 1 passed, 36.68 s; gate 0.7304 and relevance 0.2814 from actual multilingual checkpoint; no calibration claimed |
| 00:33:31 | real recall usecase model target | 1 passed, 42.63 s; actual Laya/E5, two persisted loaded identities, 85 context characters, no duplicate note |
| 00:34:21 | context-control real host target | failed with actual host error `Cursor cannot be combined with order` |
| 00:34:39 | same target after omitting order from cursor requests | 1 passed, 2.01 s; full pinned memory, persisted missing-cutoff notice, no observer observations, no conversation model request |
| 00:35:11 | actual host local recall model target | 1 passed, 45.51 s; `PASS: actual OpenCode context hook loaded the real E5/Laya-selected note; conversation model requests=0.` |
| 00:40:20 | `npm run test:host` after typecheck/build | 5 passed in 26.37 s; actual packed/installed package, real TUI, commands, inference denial and context hook |

The complete Desktop runner was also rerun with the new dependencies and server code. Its image installed 432 packages, built the GUI at 65.81 kB and ran the actual Desktop 2.4.1 without mounts, credentials or external network. It again printed `PASS: OpenCode Desktop 2.4.1 own dialogs exported exact CRLF bytes; 1 session, 0 assistant messages, 0 pending forms.`

Local embeddings use `@huggingface/transformers` 3.8.1, the unchanged configured `Xenova/multilingual-e5-small`, q8 CPU inference, query/passage prefixes and normalized mean pooling. All model files use the supplied temporary cache. Actual vectors, not invented embeddings, feed the on-disk SQLite cache. Laya tests start their own actual 0.4.8 server through `uv`, with isolated HOME/Python/Hugging Face caches and no credentials. Explicit test cutoffs are not product defaults.

The Windows CI workflow is present but has not been pushed or executed remotely. It retains real remote acceptance; no mock provider, disabled live test or credential substitution was introduced.

## Local-model and client continuation

At 00:40:56 the full local-model run reported 4 passed and 1 failed. The semantic test found `Coffee.md` above the Portuguese deployment instruction: unrestricted FTS scores for incidental words had overwhelmed semantic similarity. The hybrid search now adds the FTS score only for a full literal query match; semantic similarity still ranks cross-language results. At 00:44:07 the semantic regression and real Laya diagnostic reported 2 passed in 47.93 s.

The doctor now runs an actual Laya diagnostic when Laya is selected, even if recall cutoffs are missing. Jev diagnostics still inspect the active catalog without a remote probe.

At 00:49:39 the complete offline suite reported 103 passed in 22 files, duration 4.99 s. Biome checked 103 files with no fixes and no errors; typecheck and the combined build succeeded. The layer restriction was separately measured against an actual temporary domain-to-usecase import: it failed with `lint/style/noRestrictedImports` / `Domain imports no upper layer.` The probe was deleted.

The host rerun at 00:49:49 exposed an asynchronous terminal assertion: the output after the `Export folder` title arrived before the `esc` footer. The test now waits for that actual footer instead of immediately reading a partial stream. At 00:50:39 the full host selection reported 6 passed in 5 files, duration 31.27 s, including the real TUI toast and persistent one-time setup notice.

At 00:51:20 the complete local-model suite reported:

```text
Test Files  6 passed (6)
     Tests  6 passed (6)
  Duration  195.35s
```

That run included the actual host context hook, actual local recall, Laya diagnostics, classifier probabilities, model download and multilingual semantic refresh. The current relevance wording returned gate 0.7304 and relevance 0.1169 in the service scenario; this is evidence for retaining no shipped Laya cutoffs, not a calibration result.

The Desktop runner then also checked the typed status event through its real GUI toast and printed `PASS: actual Desktop rendered the typed memory status event as its own toast.`

The notice fallback's real host regression first failed because there was no session notice. Its initial implementation then demonstrated the native API's actual behavior: `resume: false` produced no delivered history yet and exactly one pending synthetic inbox item with `delivery: steer`. The public SDK describes those notices as waiting for the next wake. The test now asserts that precise behavior and then submits a real user request: the notice appears in history, while the real denial policy measures zero notice messages in the prospective model context and zero model requests. At 00:59:00 the notice scenario and command scenario reported 2 passed in 13.29 s. This is not an immediate transcript write or a model-triggering notification.

TUI and GUI now acknowledge notices through the typed RPC contract; only an unclaimed notice gets that native non-resuming fallback. Projection and request hooks exclude these marked synthetic notices from observation, primary context, compaction, title and transient generation inputs. The observer event routing also requires an assistant ID from an actual completed step instead of treating any historical assistant as evidence of a new model step.

At 01:00:39 the complete host selection passed six scenarios but failed the new TUI inbox-empty assertion: a toast was shown but one native fallback remained queued. Sending the RPC acknowledgement with the event's actual location corrected the scoped delivery. At 01:02:47 typecheck/build succeeded and the same actual TUI scenario passed in 5.17 s, including the empty inbox assertion; the GUI acknowledgement uses that same explicit event location.

## Final measured local checkpoint

- At 01:04:11, `npm test` reported 103 passed in 22 files, duration 5.79 s. Biome checked 104 files without fixes/errors; typecheck succeeded.
- At 01:09:39, `npm run test:host` reported 7 passed in 6 files, duration 51.27 s. This includes actual packed installation, typed TUI notice acknowledgement with no duplicate queued notice, native fallback delivery and exclusion from the prospective model context.
- At 01:11:30, the actual-host E5/Laya model scenario was rerun after the final hook/notice changes: 1 passed, duration 44.60 s, and `PASS: actual OpenCode context hook loaded the real E5/Laya-selected note; conversation model requests=0.`
- A subsequent typecheck and Biome run also succeeded; Biome again checked 104 files without fixes.

The latest full Desktop image rebuild failed while committing npm's layer with `no space left on device`. The Docker filesystem measured 40 GB total and 1.6 GB available after removing only the exact failed container and image IDs created by this continuation. No global prune or deletion of other sessions' images/volumes was performed.

The alternative route reused the exact owned, previously built dependency layer `14e8325e084f7e03d01a5dcfd1759116c225b4d767a40ae75f8d0660885cf985`, copied the current source and rebuilt the server/TUI/GUI (71.99 kB GUI). A fresh container measured `mounts=[] network=none ports={}`. Running the existing `desktop-profile.mjs` and `desktop-ui.py` against the actual Desktop 2.4.1 returned:

```text
PASS: OpenCode Desktop 2.4.1 own dialogs exported exact CRLF bytes; 1 session, 0 assistant messages, 0 pending forms.
PASS: actual Desktop rendered the typed memory status event as its own toast.
```

The current desktop assertion additionally checked an empty native inbox after the GUI acknowledged its notice. That exact container and temporary Dockerfile were removed. This proves the current actual application scenario, not a successful fresh dependency-layer rebuild after the disk-space failure.

### Files changed in this continuation

- `src/domain/{recall,session}.ts`.
- `src/services/{embeddings,vectors,decisions}.ts`.
- `src/usecases/{semantic,recall,decision-diagnostic,pipeline,doctor}.ts`.
- `src/opencode/{server,coordinator,sources,rpc,decisions,tui}.ts` and `gui.tsx`.
- `package.json`, `package-lock.json`, `biome.json`, `vitest.config.ts`, `vitest.model.config.ts`, `.github/workflows/ci.yml`.
- Domain/usecase recall tests; pipeline tests; actual embeddings, decision, semantic, recall and diagnostic model tests.
- `tests/helpers/{host,index,laya,processing}.ts` and `tests/helpers/no-inference/{index,rpc}.ts`.
- Actual host command, TUI, context, notice, processing, recall and local-recall model scenarios under `tests/e2e/`.
- `scripts/desktop-assert.mjs`, `tests/helpers/desktop-ui.py`, `README.md` and this evidence file.

The reconstruction is not declared complete: remote-model acceptance remains blocked by the previously rejected OmniRoute credential, with live tests enabled and no new rejected-key probe. Windows Desktop and the unpublished Windows CI workflow have no runtime result here; `machine.list` returned an empty machine list. No commit, push or release was performed.

## Final requested corrections: CI, per-prompt recall and consolidation reconciliation

Windows is not an exclusive user-held prerequisite: GitHub Actions `windows-latest` is the available route. Its independent execution is being coordinated separately. No commit, push, release, workflow dispatch or remote credential probe was performed in this correction.

### Behavioral red → green, without a model substitute

At 01:21:49 the targeted recall/consolidation tests reported **3 failed, 3 passed**. The cached second prompt returned both prompts' recall text. Reopening a partially published SQLite plan after an unrelated configuration change failed with `Configuration changed during consolidation`; destination/limit changes failed with the same permanent revision mismatch instead of a reconciled plan.

At 01:23:52 recall, consolidation and the actual cache-discovery test reported **7 passed**. Additional resource regressions cover divergent published bytes and incomplete new source coverage. At 01:30:17 a further recall test failed because a checkpoint omitted the already published recall bodies. The continuation renderer now retains complete historical recalls only for original user IDs inside its actual snapshot.

At 01:31:38 the final directed command was:

```text
node scripts/develop.mjs npm test -- tests/usecases/recall.test.ts tests/usecases/consolidation.test.ts tests/scripts/ci-cache.test.ts
Test Files  3 passed (3)
     Tests  9 passed (9)
  Duration  2.36s
```

These are pure selection/projection rules and real temporary files/SQLite. There is no replacement classifier, helper session, LLM, clock or embedding in these tests.

`src/domain/recall.ts` separates the current prompt from visible historical records. `src/usecases/recall.ts` caches/idempotently returns that prompt alone; a closed/disabled gate returns no new system recall. Oversized cached text is not cut into partial notes. `coordinator.ts` places earlier complete recall beside its original visible prompt as explicitly historical system-role evidence, rather than accumulating it in the current system block. Native user history remains unchanged. The actual-host control measures zero current recall characters, a complete historical recall, and zero model requests.

`src/usecases/consolidation.ts` checks actual planned publications before reconciling current configuration. Matching published bytes get a persisted publication fingerprint and keep their original root/identity. Only unpublished entries can move to the new configured destination with the same IDs. Incompatible note/journey limits persist reconciliation problems without consuming observations; restoring compatible limits resumes the same plan. Divergent or missing recorded publications are refused, not overwritten or recreated. Completed records and continuity retain the actual publication roots.

### CI and cache evidence

`.github/workflows/ci.yml` now has separate `no-inference`, `inference` and unconditional `complete-acceptance` jobs. Secrets exist only in `inference`. Its command remains `npm run test:e2e`, collecting the entire original suite without new exclusions, skips or bail. Complete acceptance requires both job results to be `success`; failed/cancelled/skipped model acceptance cannot become global success.

Concurrency keys ordinary branches by workflow, head repository and branch. Default-branch/release/tag groups include run ID and attempt, avoiding both running and pending cross-run cancellation for protected refs.

`scripts/ci-cache.mjs` reads the actual `npm_config_cache` from the isolated launcher and exports only `_cacache`; the real test compares it with `npm config get cache`. The old `setup-node` default cache was removed because the launcher does not use that path. Compiled `build/src` and `dist` are uploaded by the no-inference job and consumed by the model job.

The first offline install correctly reported `ENOTCACHED` for `zod-4.3.6.tgz`. Warming that exact profile with `npm ci --ignore-scripts --no-audit --no-fund --prefer-offline` installed 434 packages in 6 seconds. Repeating `npm ci --offline --ignore-scripts --no-audit --no-fund` then installed **434 packages in 6 seconds**, proving this cache is actually consumed. No model request or credential participates.

No script/test uses Chromium, Playwright or Puppeteer. The existing desktop driver uses X11 and OCR, and CI does not execute that Linux Docker driver. No browser cache with no consumer was added.

Official `actionlint` v1.7.7 validated the final workflow with exit 0, including the protected-ref concurrency expression. The launcher also uses Node's npm CLI directly on Windows rather than attempting to spawn a `.cmd` shim as an executable. Windows runtime validation itself is left to the requested independent Actions run, not described as missing user access.

`vitest list --config vitest.e2e.config.ts` collected **14 enabled scenarios**, including actual live import, observer/consolidation and compaction. The verified connections are `server.ts`'s `memory-import` executor → `MemoryImport.run` → actual `workerFactory`; completed-step events → `SessionPipeline.observe` → observer and consolidation publication; public `compaction` hook → snapshot/history projection → `SessionPipeline.compact` → the hook's own summary result.

### Stabilized source checkpoint for independent snapshot

The final verification through the isolated launcher at 01:34:09 completed:

```text
npm test
Test Files  23 passed (23)
     Tests  109 passed (109)
  Duration  6.43s

npm run lint
Checked 106 files in 22ms. No fixes applied.

npm run typecheck
tsc --noEmit

npm run build
dist/gui-experimental.cjs  71.99 kB

npm run test:host
Test Files  6 passed (6)
     Tests  8 passed (8)
  Duration  86.33s
```

The host run includes the real historical-recall projection check, not a fabricated plugin context or model. The unchanged native user message, complete historical recall, current system recall size zero for a closed/disabled gate, full pinned memory and zero model requests were asserted against the actual host and real SQLite.

The final `actionlint` command also exited 0:

```sh
node scripts/develop.mjs go run github.com/rhysd/actionlint/cmd/actionlint@v1.7.7 -shellcheck= -pyflakes= .github/workflows/ci.yml
```

Changed sources for these corrections: `.github/workflows/ci.yml`; `scripts/{ci-cache,develop}.mjs`; `src/domain/{recall,consolidation,conversation,session}.ts`; `src/services/decisions.ts`; `src/usecases/{recall,consolidation}.ts`; `src/opencode/coordinator.ts`; the recall/consolidation/cache regression tests, historical-context host control and typed denial-policy measurements; the local recall acceptance expectation; `README.md` and this evidence file.

No inference (remote, Jev or local model) was run during these final corrections. The remote acceptance suite remains enabled and mandatory for complete acceptance. Its remaining exclusive secret dependency is a valid authorized OmniRoute credential, not access to a user-held Windows machine. The separate independent Windows/snapshot execution has not been awaited or claimed as passed. Source writes and local verification jobs are complete; no commit, push or release was performed.

## Windows launcher regression investigation

The independent snapshot run `47988361192` failed before Vitest printed its banner. Diagnostic commits were pushed only to `validation/rewrite-windows-7tvzl2jc`; the full delivery workflow was not modified.

Run `47989300377` measured Vitest 3.2.4 version invocations through npm exec, the actual `.cmd` shim and direct Node, both inside and outside the isolated launcher: all exited 0. Rollup, esbuild and `@opencode/cli-windows-x64/bin/opencode.exe` existed on disk. The nonexistent `cli-win32-x64` spelling was also measured.

Run `47989595736`, SHA `1732303f757ef26232d852188e587ccc1f8c386c`, ran the original `npm test` in four environments inside the launcher. Baseline and PATHEXT-only exited 1 with no Vitest banner. ComSpec-only passed all 109 tests in 35.73 seconds; ComSpec plus PATHEXT passed all 109 in 34.54 seconds. Thus the functional fix preserves only ComSpec in `scripts/develop.mjs`; PATHEXT was not added.

Run `47990003530`, SHA `e033b64e4c9b21a41f653babff99f571aa9b58eb`, passed the original offline suite, lint, typecheck and build. Host startup then exposed the helper's incorrect `@opencode/cli-win32-x64` package name, while the real installed package uses `windows`. The cold isolated npm install was terminated by its 60-second child-process deadline after 61.46 seconds. The helper now selects the actual package name and permits 180 seconds for that operation, without changing test assertions or coverage.
