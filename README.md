# GPT Prompt Suggestion

English | [한국어](README.ko.md)

Inspired by [composer predictions](https://learn.chatgpt.com/docs/features/composer-predictions), the GPT feature in the Codex app that suggests your next message. This plugin brings the same idea to any chat in Paseo, including chats with other models. GPT writes the suggestion through your own Codex sign-in.

![A suggested next message in gray text in the Paseo composer, with a Tab hint and a lit light bulb above it](assets/composer.png)

*Illustration of the desktop composer. Press Tab to use the suggestion, or just type your own message.*

This is an independent community plugin. It is not affiliated with OpenAI and does not use OpenAI's own predictions feature, so suggestions [count toward your usage](#usage-limits).

Turn on the light bulb above a chat's composer. After a reply, the plugin asks Codex for one useful next message in the language and tone of the conversation. By default it looks for an unresolved part of your request. If there is nothing useful to add, the composer stays empty.

For example, if you asked for a fare including the bicycle fee and got only the base fare, the draft might ask “How much is the trip with my bicycle?”

## Setup

You need Paseo 0.22.4 or later on both the daemon and the client, and the [Codex CLI](https://github.com/openai/codex) installed and signed in on the **daemon host**. If you already run GPT chats through Codex in Paseo, you have both. The plugin starts a local `codex app-server` process and uses its sign-in. It does not ask for an API key.

1. Paseo plugins are off by default. Turn on **Settings → Plugins → Enable plugins**. Plugins are trusted code without a sandbox, so read the source first.
2. On the daemon host, run:

   ```bash
   paseo plugin install git:wlrudxo/paseo-gpt-prompt-suggestion
   paseo plugin ls
   ```

   The plugin should show `running`. Paseo supplies the runtime libraries. No npm install or build step is required.
3. Open a chat and click the light bulb above the composer. Each chat starts off.
4. Optional: open **Settings → Plugins → GPT Prompt Suggestion** and choose the model and reference documents. See [an example setup](#example-setup).

An AI agent can do step 2 for you. Steps 3 and 4 happen in the Paseo app. `paseo plugin update gpt-prompt-suggestion` gets a newer version.

The plugin looks for an executable on the daemon's PATH, ignoring relative entries. On Windows it checks for a native executable and the x64 and ARM64 npm package layouts, including the roaming npm directory. It does not execute shell shims. On macOS and Linux it also checks common user, system and Homebrew bin directories.

## Usage limits

**On the $100/month ChatGPT Pro plan, 100 suggestions use about 0.4% of the weekly Codex limit (as of December 29, 2026).** At 100 suggestions a day, that is about 3% of the weekly limit.

| Suggestions per day | Share of the weekly limit |
| --- | --- |
| 30 | about 1% |
| 100 | about 3% |
| 200 | about 5.5% |

One reply in an enabled chat is one suggestion. This is our own estimate, not an official figure. It comes from the logged token counts of 232 requests with GPT-6.3 Astra, mostly at high reasoning effort with reference documents attached, and from credit prices. Longer replies and larger documents cost more. Expect a larger share on a smaller plan. A cheaper model lowers it the most. Limits and prices can change.

## Using a draft

- Each chat starts off. The lit bulb means suggestions are on. An arc indicates work in progress, a check means a draft was generated, a dash means no suggestion and an exclamation mark indicates an error.
- On desktop and web, focus the empty composer and press **Tab** to insert the preview or **Esc** to dismiss it. Inline previews depend on Paseo's textarea layout. When the plugin cannot locate a single field, it offers a clickable draft instead.
- On a compact screen, tap the suggestion or type a single space in the empty composer. The preview shows up to three lines. You can review and edit the full draft before sending. The plugin never sends it.
- Typing hides the suggestion. Clearing the composer, returning to a tab, switching the bulb off and on, or reloading the plugin restores the same completed suggestion. Inserting or dismissing it clears it for that reply.

## Settings

Open **Settings → Plugins → GPT Prompt Suggestion**. Save changes to use them for the next generation. All authorized clients of the host share these settings. The controls follow Paseo's language, with English as the default and Korean available.

![Settings form rendered with synthetic values](assets/settings.png)

| Setting | Behavior |
| --- | --- |
| Suggestion prompt | Edit the full drafting prompt (up to 16,000 characters). Choose **Use built-in prompt** and save to return to the English built-in text and follow future updates. This replaces your own prompt. |
| Always read | Enter one absolute path per line. `~/` refers to the daemon user's home. |
| Working folder | Enter relative names, one per line. The plugin reads at most one file from this list. |
| Codex model | Leave empty for the CLI default or enter a model ID available to your account. |
| Recent turns | Start a thread with 1 to 100 recent turns. The default is 20. The thread can grow beyond this window. |
| Reasoning effort | Low, medium, high (default) or extra high. Choose a level supported by the model. |
| Advanced | Add conditional document rules or explicit search roots. |

**Fixed instructions** shows the exact text appended to the prompt. It describes the input, tells the model to treat supplied text as data and specifies the output format. Both parts appear as sent, regardless of interface language. Conversation and document data arrive separately. Only a changed prompt is stored. Editing it starts a fresh thread on the next generation. Existing additional instructions become part of a custom prompt on upgrade.

### Choosing documents

Leave all three document fields blank to read no files. For example, put `brief.md` and `docs/brief.md` on separate lines in **Working folder**. The plugin checks both names in order in the chat's working folder before trying its parent. It stops at the first usable file. The nearest folder containing a `.git` directory or worktree marker file is included. Outside Git it checks only the working folder. A matching file added later can be sent automatically.

Choose only trusted UTF-8 files that you can share with the provider. Supported extensions are `.md`, `.markdown`, `.txt`, `.org` and `.rst`. Use up to 32 entries across **Always read** and **Advanced**, plus up to 32 working folder names. Missing, empty, linked or oversized files (over 256 KiB each) are skipped. Keep your selection small enough for the model's context window. A basic credential filter can miss secrets in both conversations and files.

### Example setup

This is close to how we use it. The suggestions improve most when the model can read what you are working on.

| Setting | Value |
| --- | --- |
| Suggestion prompt | Built-in, or your own in your language |
| Always read | A short note about you: goals, preferences and how you like answers, for example `~/notes/about-me.md` |
| Working folder | `STATUS.md` and `docs/STATUS.md` on separate lines, where each project keeps its current state and next steps |
| Codex model | `gpt-6.3-astra` |
| Recent turns | 20 |
| Reasoning effort | High |

With this, one setup covers every project. Each chat reads the shared note and the status file nearest to its own folder.

### Advanced document rules

Use one JSON object per line in **Advanced**. These examples are independent.

```jsonl
{"path":"~/notes/style.md","when":[{"title":"Writing"},{"labels":{"topic":"editing"}}]}
{"nearest":["brief.md","docs/brief.md"],"roots":["~/projects"]}
```

Any matching entry in `when` selects the rule. Conditions within an entry all have to match. Use an exact `title`, an `exceptTitle`, exact `labels` (null for absent), or `under` with a list of folders. Folder matches are strict descendants. Without `when`, a rule applies to every enabled chat.

A `nearest` rule tries the listed relative names in order in the chat's working directory, then each parent below the closest matching root. It stops at the first usable file and excludes the root itself. Choose roots you trust. New matching files there may be sent without another prompt. For Windows JSON paths, use forward slashes or escape backslashes.

## Cost and data flow

Enabling a chat can process its latest completed reply. Each eligible reply uses one model request, including a request that returns no draft. Your Codex plan or configured provider determines usage limits and charges. After about 1.4 seconds with an empty composer in a visible idle chat, generation can start. Leaving or typing before it starts cancels the wait. Work already running can still consume usage. Turning the bulb off stops active work. A failed or interrupted request may be attempted again.

The plugin sends direct user messages and final assistant replies, the suggestion prompt and fixed instructions, and any selected document names and contents through the local Codex CLI to its model provider. It skips tool events and does not attach images. Messages may themselves contain private data. The CLI uses its own configuration and sign-in. The plugin requests read-only operation, disables tools and configured MCP servers for the session, and rejects tool requests. It makes no separate analytics requests.

Each chat uses its own Codex thread. Later requests append new turns and document edits. A removed document is marked as removed. New files, large rewrites and expensive line comparisons use full text. The thread starts over after a failed or interrupted request, lost timeline position, changed settings or document scope, or when it reaches 80 calls or 96,000 reported tokens. Provider caching varies.

Paseo stores host settings, including file paths and custom prompts. Under `$PASEO_HOME/plugin-data/gpt-prompt-suggestion/` (default `~/.paseo/plugin-data/gpt-prompt-suggestion/`), the plugin stores unencrypted per-chat state. This includes the switch, thread ID, timeline cursor, counters, latest document copies, last result and draft until cleared. Local rotating usage logs record a shortened chat ID hash, timing, outcomes, interaction flags and token counts. They omit message and draft text. Switching off or removing the plugin does not wipe these files. To clear them, stop the plugin and remove its data directory. Codex session history and provider retention are separate. Removing a document from settings does not erase earlier copies or history.

## Compatibility and development

In daily use on Windows with Paseo 0.22.4 and Codex CLI 0.180.0. Installation was also checked on an empty Paseo host. The settings screenshots show the form with simulated host data. Native mobile behavior, macOS and Linux remain unverified. CLI flags and the desktop composer layout can change between releases.

For local checks with Node 24, run `npm ci --ignore-scripts`, `npm run typecheck` and `npm test`. Tests use synthetic data and do not call a model. To rename the plugin before distribution, run `npm run rename -- new-id "New name"`. This updates the manifest, runtime identity, package files and documentation. The checkout folder and any existing settings or state are separate.

[MIT license](LICENSE)
