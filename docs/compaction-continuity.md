# Compaction continuity: replaying issue #1

The [regression test](../tests/e2e/compaction-continuity.e2e.test.ts) imports the same
[recording](../tests/fixtures/compaction-continuity/recording.json) into a fresh OpenCode 2.4.1 server for each run.
It is a controlled conversation, not an export of either session reported in [issue #1](https://github.com/DavyMassoneto/opencode-obsidian-memory/issues/1).
SHA-256: `a1c208a671719f722aafaefcc82aedf1f10a317a94f835d535def67c0cf0275c`.

The release receipt and cleanup check were read with the real `read` tool. Their outputs were 8,331 and 8,117
characters. The replay uses `omniroute/cc/claude-haiku-5-5`, an observer page size of 1,500 tokens and an OpenCode
keep budget of 300 tokens. All 11 expected values occur in tool outputs before the cut. The test checks that no
value occurs in the retained context, then asks the resumed agent for the values without letting a tool lookup
count as a pass.

## Before: `0b725db` (0.1.2)

Both the plugin summary and the resumed answer contained **6 of 11** values: the fork, branch, PR, build run ID and
both versions. Both missed the workflow path, artifact ID, both artifact filenames and the cleanup from 213 to 122
entries. The checkpoint had no objective, instructions, work-state, artifacts or pending section. One answer
reconstructed the instructions and next step but gave the *input receipt filenames* as the release artifacts.
In the comparison with the final test, the model instead reported the artifacts as “not recorded in my notes”
and asked the user to confirm the instructions and facts against the original messages.

OpenCode kept the conversation from `msg_24020cc5e0013KHUceKZseFZSA`. The plugin's predicted boundary was a
different message. On this particular replay all four source records before the host boundary were inside an
observed range. In 0.1.2 the observer received only the first 6,000 characters of each long result at this setting.
The workflow, artifact names and cleanup check came after that limit: a recorded range did not mean the observer
had seen the whole result. None of the four source records had a stored indication that every page was read.

The separate [storage scenario](../tests/e2e/observation-storage.e2e.test.ts) exercised a session with 120 existing
ledger entries. The unpatched plugin overwrote `cycle/000101` instead of appending beyond the last entry. Neither
measurement identifies the exact cause of the two historical gaps reported in the issue.

## After

| Same recording, same `keepID` | Before | After |
| --- | ---: | ---: |
| Expected values in the retained tail | 0/11 | 0/11 |
| Expected values in the summary | 6/11 | 11/11 |
| Expected values backed by stored literal tool evidence | 0/11 | 11/11 |
| Expected values in the answer without tools | 6/11 | 11/11 |
| Source records whose IDs fall in an observed range before `keepID` | 4/4 | 4/4 |
| Source records in ranges marked fully read before `keepID` | 0/4 | 4/4 |

The resumed agent named `.github/workflows/release-ledger-candidate.yml`, `bundle-kiwi-81`,
`bundle-kiwi-81.tgz` and `bundle-kiwi-81.sig`, and reported that the cleanup went from 213 entries to 122.
The **Work state** section attributed those counts to `cleanup-check.txt`; none of the 11 values appeared in
the 1,105-character retained tail.
Each page of a long `read` result keeps the file path from the tool call and its page number. Both reads in this
recording span two pages; page 1 ending does not mean the original read stopped there.
Checking whether the user said something does not erase a file's literal output: the checkpoint keeps the
tool excerpt separate from the observer's description and its attribution.
It recalled which receipt to read first and which check to run second, the open PR, and the pending review
and signing step. It did not ask the user to reconstruct the instructions or reconfirm the cleanup; signing
still required confirmation. The cleanup check in this recording was a read of the saved result, not a second
execution of the deletion or a fresh count. The independent storage replay also preserved every preexisting
key and appended the new observation *after* the last page.

In the [successive-cuts scenario](../tests/e2e/compaction-successive.e2e.test.ts), the build run ID was in the
first cut's retained tail but not in the second's. It was still in the second summary. A carried objective
names the original user message the plugin verified before the first cut. Asked separately whether
the user had already authorized publication, the resumed agent answered **no** and stated the release objective.
The test client waits for OpenCode to deliver the specific user message before accepting an execution-ended
event. The completion of an earlier turn therefore cannot stand in for the response to the post-cut note.
In the [objective-change scenario](../tests/e2e/compaction-objective-switch.e2e.test.ts), the user explicitly
stopped the Ledger release and switched to Atlas. Neither the new name nor the stop instruction was in the
second tail. The resumed agent named **Atlas** as current and **Ledger** as replaced, without calling tools.

The [fallback scenario](../tests/e2e/compaction-fallback.e2e.test.ts) checks the first observation on disk,
then makes the observer unavailable. The later user message has no fully read range. Instead of publishing a
partial checkpoint, the plugin leaves the cut to OpenCode. On resuming, the agent still identifies the objective
and the build run mentioned after the observer stopped.
The same test file covers an upgrade: a pre-upgrade record listed the message IDs for a long tool result but
omitted the build ID at its end. A later observation did not make the old range trustworthy; OpenCode wrote the
summary, and the resumed agent could name the build ID without tools.

## Reproduce

With the fix, `npm run validate` passed lint, TypeScript, the offline suite (2,301 passed, 52 skipped) and the
GUI build. The live tests below run separately.

```sh
npm run test:e2e -- tests/e2e/compaction-continuity.e2e.test.ts -t 'after /compact'
npm run test:e2e -- tests/e2e/compaction-successive.e2e.test.ts tests/e2e/compaction-objective-switch.e2e.test.ts
npm run test:e2e -- tests/e2e/compaction-fallback.e2e.test.ts
npm run test:e2e -- tests/e2e/observation-storage.e2e.test.ts
```

Use the same test checkout and recording for both packages. Set `E2E_MEMORY_PACKAGE` to the absolute path of an
installed 0.1.2 checkout for the baseline; unset it to use the current worktree. Both runs use temporary projects,
vaults and databases. `Continuity` reports the actual kept boundary and coverage, and distinguishes values in the
observer's stored text, source evidence and rendered summary. `Resume` reports which values the model recovered.
