# Vision — opencode-obsidian-memory

An OpenCode V2 plugin that gives the agent long-term memory stored as Obsidian-native notes the user can open and edit.
Ported on 2026-11-25 from `D:\Projects\pi-obsidian-memory-v2`, whose maintainer stopped supporting pi. The pi project
is reference only; its decisions carry over unless replaced below. Every decision here was made by the user.

## Decisions

1. **New repository.** The host-independent core (domain, services, usecases, shared) was copied; the pi layer was not.
2. **OpenCode V2 only.** `@opencode/plugin`, `Plugin.define`, config key `plugins`. OpenCode V1 is not supported.
3. **Dialogs.** Commands detect the client and show its own dialogs: the terminal part and the desktop part. Where no
   own dialog exists (the web app) or nobody answers, they fall back to OpenCode's question form. End-to-end tests cover
   the form, the terminal dialogs and the desktop dialogs; the user does no manual testing (2026-11-26).
4. **Compaction.** How much conversation stays verbatim after compaction is OpenCode's own `compaction.keep.tokens`;
   the package has no setting of its own for it. The package writes the summary and triggers compaction.
   `/memory-doctor` shows the value read from the config files in OpenCode's order (global, then project), or the
   default 15000, with a note that config from environment variables or managed config is not shown.
5. **Jev.** The default decision model is TypeSafe's `jev-1.14.0`, a fixed version, through OpenCode's model catalog
   with the user's TypeSafe key. It was `jev-latest` until TypeSafe stopped accepting that name (2026-11-25); 1.14.0 is
   what `jev-latest` served when it worked. Moving to another version is the user's decision.
6. **Phases.** Base; memory in the chat; relevant memory; commands with dialogs; observation cycle; release. All six
   approved to run back to back, stopping only for product decisions.
7. **Data folder.** Config, search index and the embeddings model cache all live in
   `~/.config/opencode/opencode-obsidian-memory`.
8. **No import of the pi config.** The user runs `/memory-setup` and `/memory-init` again; vaults and notes stay where
   they are.
9. **Notices and status.** Shown like the dialogs: in the terminal and desktop parts, notices as toasts and the
   observation status in each client's own place. With no own part (the web app), a notice becomes a visible message
   in the session and the status is not shown. End-to-end tests cover the terminal and desktop parts too.
11. **Tests never show on the user's screen.** The desktop e2e runs the app on a private Windows desktop
    (`CreateDesktop`) and checks that no window reached the user's desktop before driving it; browsers run headless
    only; the terminal e2e runs in a pseudo-terminal (2026-11-27).
10. **Helper session for model calls.** Calls that need a system prompt and a reasoning level (import, observer,
    consolidator) run in a session the plugin creates with a clear title, reuses during the task and deletes at the
    end. OpenCode cannot hide it, so it shows in the session list while it runs.
