import type { MemoryConfig } from "#src/usecases"
import type { EmbeddingChoice } from "./types.ts"

export const MEMORY_SETUP_COMMAND = "memory-setup"

export const MEMORY_INIT_COMMAND = "memory-init"

export const MEMORY_IMPORT_COMMAND = "memory-import"

export const MEMORY_EXPORT_COMMAND = "memory-export"

export const MEMORY_DOCTOR_COMMAND = "memory-doctor"

export const MEMORY_SETUP_DESCRIPTION = "Choose or attach the global memory vault and write the memory config"

export const MEMORY_INIT_DESCRIPTION = "Register this folder as a project with its own memory vault"

export const MEMORY_IMPORT_DESCRIPTION = "Import what pi-observational-memory wrote in .memory/ into the memory vaults"

export const MEMORY_EXPORT_DESCRIPTION = "Export the global and project memory as one .zip file"

export const MEMORY_DOCTOR_DESCRIPTION = "Check the memory for problems and offer to complete blank notes"

export const SETUP_CREATE_OPTION = "Create a new vault"

export const SETUP_ATTACH_OPTION = "Attach an existing folder"

export const SETUP_MODE_TITLE = "Global memory vault"

export const SETUP_VAULT_TITLE = "Vault folder (absolute path)"

export const SETUP_KEEP_VAULT_TITLE = "Vault folder (leave empty to keep the current one)"

export const SETUP_VAULT_PLACEHOLDER = "Absolute folder path"

export const SETUP_OBSERVER_MODEL_TITLE =
  "Chat model for the observer and the consolidator (they summarize the conversation for compaction and fold the oldest observations into notes; the model in use is the default and Escape keeps the one marked)"

export const SETUP_AGENT_MODEL_TITLE =
  "Chat model for the memory agent (a small model, it searches memory at session start; sorted by price; Escape keeps the current one)"

export const SETUP_NO_MODEL = "No chat model is available. Connect a model in OpenCode, then run /memory-setup again."

export const SETUP_CANCELLED = "Setup cancelled: nothing changed."

export const SETUP_DONE = "Memory is set up. Global vault:"

export const REPAIR_TITLE = "The memory config needs changes"

export const REPAIR_CONFIRM_LINE = "Continue and rewrite it with every key?"

export const REPLACE_LINE = "The file is not valid JSON and will be replaced."

export const INIT_NAME_TITLE = "Project name (empty keeps the suggested one)"

export const INIT_VAULT_TITLE = "Project vault folder (absolute path; created if missing)"

export const INIT_REPOINT_VAULT_TITLE = "New vault folder for this project (absolute path; created if missing)"

export const INIT_VAULT_PLACEHOLDER = "Absolute folder path"

export const INIT_SETUP_HINT = "Run /memory-setup first."

export const INIT_CANCELLED = "Init cancelled: nothing changed."

export const INIT_DONE = "Project registered:"

export const IMPORT_NO_FILES = "No pi-observational-memory files were found in"

export const IMPORT_DONE = "Imported"

export const IMPORT_STOPPED = "It stopped early:"

export const IMPORT_SETUP_HINT = "Run /memory-setup first."

export const IMPORT_SESSION_TITLE = "obsidian-memory: import"

export const IMPORTING_STATUS = "memory: importing"

export const OM_FOLDER_LABEL = ".memory"

export const EXPORT_FOLDER_TITLE = "Save the export in which folder? (empty: the working folder)"

export const EXPORT_NAME_TITLE = "File name (empty: the suggested one)"

export const EXPORT_CANCELLED = "Export cancelled: nothing was written."

export const EXPORT_DONE = "Exported"

export const EXPORT_SETUP_HINT = "Run /memory-setup first."

export const EXPORT_NAME_TAKEN = "already exists and was kept; choose another name."

export const DOCTOR_TITLE = "Memory doctor"

export const DOCTOR_SETUP_HINT = "Run /memory-setup to create or repair the config."

export const COMPACTION_HEADING = "Compaction (OpenCode):"

export const COMPACTION_DEFAULT_SOURCE = "OpenCode's default"

export const COMPACTION_AUTO_ON = "on"

export const COMPACTION_AUTO_OFF = "off"

export const COMPACTION_SCOPE_NOTE =
  "Read from OpenCode's config files; OPENCODE_CONFIG_CONTENT and managed config are not shown."

export const NO_PROBLEMS = "no problems found."

export const COULD_NOT_CHECK = "could not be checked."

export const DOCTOR_NO_PROJECT_VAULT = "No project vault is registered for this folder."

export const DOCTOR_INVALID_HEADING = "Invalid notes:"

export const DUPLICATES_HEADING = "Copied ids:"

export const BLANK_HEADING = "Blank notes (no frontmatter):"

export const TEMPORARIES_HEADING = "Leftover temporary files:"

export const UNREADABLE_HEADING = "Files that could not be read:"

export const CUTOFF_SOURCES = new Map<string, string>([
  ["config", "config"],
  ["typesafe", "TypeSafe starting value"],
  ["missing", "missing"],
])

export const CUTOFFS_HINT = "set both cutoffs in /memory-setup, see docs/config.md#decision-models"

export const MODELS_HEADING = "Models:"

export const DOCTOR_OM_LOADED =
  "pi-observational-memory is loaded as another plugin: it compacts sessions too and only one compaction is kept. Remove it from the plugins list in opencode.jsonc."

export const COMPLETE_TYPE_TITLE = "Complete this blank note: which type is it?"

export const COMPLETE_BODY_TITLE = "Body of the new note (written in English)"

export const COMPLETE_CONFIRM_MESSAGE = "A new id and dates are added and the file is rewritten as a note."

export const COMPLETED = "Completed"

export const COMPLETE_SKIPPED = "Left unchanged:"

export const CURRENT_MARK = "(current)"

export const IN_USE_MARK = "(in use)"

export const PRICE_SEPARATOR = " · "

export const PRICE_DECIMALS = 4

export const DISCLOSURE_TITLE = "Before setup: what leaves this machine"

export const CHAT_MODELS_DISCLOSURE =
  "The observer, the consolidator and the memory agent send conversation and note content to the chat models you chose."

export const JEV_DISCLOSURE = "TypeSafe (Jev) receives your messages and candidate notes."

export const REMOTE_EMBEDDINGS_DISCLOSURE =
  "The remote embeddings provider receives note content, secrets included, and search queries."

export const SETTINGS_TITLE = "Memory settings (Done or Escape leaves)"

export const DONE_LABEL = "Done"

export const SAVED = "Saved:"

export const RELOAD_NOTE =
  "The Don't forget notes already loaded into this conversation's memory block update at the next session."

export const OBSERVER_MODEL_TITLE =
  "Chat model for the observer (it summarizes the conversation into observations; Escape keeps the current one)"

export const OBSERVER_THINKING_TITLE = "Observer thinking level (Escape keeps the current one)"

export const CONSOLIDATOR_MODEL_TITLE =
  "Chat model for the consolidator (it folds the oldest observations into notes; Escape keeps the current one)"

export const CONSOLIDATOR_THINKING_TITLE = "Consolidator thinking level (Escape keeps the current one)"

export const AGENT_MODEL_TITLE =
  "Chat model for the memory agent (it searches memory at session start; Escape keeps the current one)"

export const DECISION_TITLE = "Decision model (Escape keeps the current one)"

export const JEV_OPTION = "Jev (TypeSafe, by API)"

export const LAYA_OPTION = "Laya (local)"

export const LAYA_ENDPOINT_TITLE = "Laya endpoint (empty keeps the current one)"

export const LAYA_DEFAULT_ENDPOINT = "http://127.0.0.1:8000/v1/systemone"

export const EMBEDDINGS_TITLE = "Embeddings provider (Escape keeps the current one)"

export const NONE_WORD = "none"

export const NO_PROJECTS_NOTICE = "No project is registered. Run /memory-init in a project folder to register one."

export const PROJECT_TITLE = "Project (Escape goes back)"

export const PROJECT_ACTION_TITLE = "What to do with this project? (Escape goes back)"

export const PROJECT_CHANGE_VAULT = "Change its vault"

export const PROJECT_REMOVE = "Remove it from the memory"

export const PROJECT_VAULT_TITLE = "Project vault (an existing folder; empty keeps the current one)"

export const THINKING_LEVELS: ReadonlyArray<MemoryConfig["observer"]["thinking"]> = [
  "off",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
]

export const EMBEDDING_CHOICES: readonly EmbeddingChoice[] = [
  {
    value: { provider: "local", model: "Xenova/multilingual-e5-small" },
    label: "local (Xenova/multilingual-e5-small)",
  },
  { value: { provider: "openai", model: "text-embedding-3-small" }, label: "openai (text-embedding-3-small)" },
  { value: { provider: "google", model: "gemini-embedding-001" }, label: "google (gemini-embedding-001)" },
]

export const VAULT_CREATED_LINE = "Vault folder created."

export const CREATED_HEADING = "Created:"

export const PRESERVED_HEADING = "Kept as they were:"

export const WARNINGS_HEADING = "Warnings:"

export const PROBLEMS_HEADING = "Not changed. Problems:"

export const BOOTSTRAP_STAGE_LINE = "Stopped while preparing the vault; the config was not written."

export const CONFIG_STAGE_LINE = "The vault is ready but the config was not written."
