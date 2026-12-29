# Details

Back to the [README](../README.md).

## Choosing documents

Leave all three document fields blank to read no files. For example, put `brief.md` and `docs/brief.md` on separate lines in **Working folder**. The plugin checks both names in order in the chat's working folder before trying its parent. It stops at the first usable file. The nearest folder containing a `.git` directory or worktree marker file is included. Outside Git it checks only the working folder. A matching file added later can be sent automatically.

Choose only trusted UTF-8 files that you can share with the provider. Supported extensions are `.md`, `.markdown`, `.txt`, `.org` and `.rst`. Use up to 32 entries across **Always read** and **Advanced**, plus up to 32 working folder names. Missing, empty, linked or oversized files (over 256 KiB each) are skipped. Keep your selection small enough for the model's context window. A basic credential filter can miss secrets in both conversations and files.

## Advanced document rules

Use one JSON object per line in **Advanced**. These examples are independent.

```jsonl
{"path":"~/notes/style.md","when":[{"title":"Writing"},{"labels":{"topic":"editing"}}]}
{"nearest":["brief.md","docs/brief.md"],"roots":["~/projects"]}
```

Any matching entry in `when` selects the rule. Conditions within an entry all have to match. Use an exact `title`, an `exceptTitle`, exact `labels` (null for absent), or `under` with a list of folders. Folder matches are strict descendants. Without `when`, a rule applies to every enabled chat.

A `nearest` rule tries the listed relative names in order in the chat's working directory, then each parent below the closest matching root. It stops at the first usable file and excludes the root itself. Choose roots you trust. New matching files there may be sent without another prompt. For Windows JSON paths, use forward slashes or escape backslashes.

## Fixed instructions

**Fixed instructions** shows the exact text appended to the prompt. It describes the input, tells the model to treat supplied text as data and specifies the output format. Both parts appear as sent, regardless of interface language. Conversation and document data arrive separately. Only a changed prompt is stored. Editing it starts a fresh thread on the next generation.

## Cost and data flow

The `next_move_settings` tool adds a short definition to supported interactive chats even with suggestions off. A read returns host settings, paths, the current and built-in prompts and fixed instructions to the chat model. It excludes document contents, chat history and drafts. Keep an approved app connected for writes. A concurrent settings edit requires a fresh read.

Enabling a chat can process its latest completed reply. Each eligible reply uses one model request, including a request that returns no draft. Your Codex plan or configured provider determines usage limits and charges. After about 1.4 seconds with an empty composer in a visible idle chat, generation can start. Leaving or typing before it starts cancels the wait. Work already running can still consume usage. Turning the bulb off stops active work. A failed or interrupted request may be attempted again.

The plugin sends direct user messages and final assistant replies, the suggestion prompt and fixed instructions, and any selected document names and contents through the local Codex CLI to its model provider. It skips tool events and does not attach images. Messages may themselves contain private data. The CLI uses its own configuration and sign-in. The plugin requests read-only operation, disables tools and configured MCP servers for the session, and rejects tool requests. It makes no separate analytics requests.

Each chat uses its own Codex thread. Later requests append new turns and document edits. A removed document is marked as removed. New files, large rewrites and expensive line comparisons use full text. The thread starts over after a failed or interrupted request, lost timeline position, changed settings or document scope, or when it reaches 80 calls or 96,000 reported tokens. Provider caching varies.

Paseo stores host settings, including file paths and custom prompts. Under `$PASEO_HOME/plugin-data/next-move-suggestion/` (default `~/.paseo/plugin-data/next-move-suggestion/`), the plugin stores unencrypted per-chat state. This includes the switch, thread ID, timeline cursor, counters, latest document copies, last result and draft until cleared. Local rotating usage logs record a shortened chat ID hash, timing, outcomes, interaction flags and token counts. They omit message and draft text. Switching off or removing the plugin does not wipe these files. To clear them, stop the plugin and remove its data directory. Codex session history and provider retention are separate. Removing a document from settings does not erase earlier copies or history.

## Finding the Codex CLI

The plugin looks for an executable on the daemon's PATH, ignoring relative entries. On Windows it checks for a native executable and the x64 and ARM64 npm package layouts, including the roaming npm directory. It does not execute shell shims. On macOS and Linux it also checks common user, system and Homebrew bin directories.

## Access

On protected hosts, the bulb, suggestions and host settings require `daemon.manage`. Approve the plugin on each device after its app code changes.

## Development

For local checks with Node 24, run `npm ci --ignore-scripts`, `npm run typecheck` and `npm test`. Tests use synthetic data and do not call a model. To rename the plugin before distribution, run `npm run rename -- new-id "New name"`. This updates the manifest, runtime identity, package files and documentation. The checkout folder and any existing settings or state are separate.
