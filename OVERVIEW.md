GPT Prompt Suggestion is an independent community plugin for Paseo. Turn on the light bulb in a chat to get one editable follow-up after an answer. The draft follows the conversation's language and tone. If there is no useful next step, the composer stays empty.

Press Tab to insert the desktop preview or Esc to dismiss it. On a compact screen, tap the suggestion or type a space in the empty composer. You decide when to send. Inline shortcuts depend on the desktop input layout. If the plugin cannot find the field, you can select the draft instead.

The daemon host needs a signed-in Codex CLI. Each eligible reply in an enabled chat uses one model request, even when the result is empty. Usage counts toward your plan or provider bill. You can choose the model, reasoning effort, initial turn count and drafting instructions in plugin settings.

The plugin starts Codex locally and sends conversation text, drafting instructions and optional reference documents to the CLI's model provider. It reads no reference documents by default. It starts with 20 recent turns and reuses a separate thread per chat, sending new turns and document changes where possible.

Authorized clients share the host settings. The host keeps thread IDs, progress, recent drafts, selected document copies and usage logs on disk. Codex may also retain session history. Only enable chats and select files you can share. Windows CLI calls and isolated web controls have been tested. Native mobile, macOS, Linux and live Paseo integration remain unverified.
