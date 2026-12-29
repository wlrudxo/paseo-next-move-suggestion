# Next Move Suggestion

English | [한국어](README.ko.md)

Inspired by [composer predictions](https://learn.chatgpt.com/docs/features/composer-predictions), the GPT feature in the Codex app that suggests your next message. This plugin brings the same idea to any chat in Paseo, including chats with other models. GPT writes the suggestion through your own Codex sign-in.

![A suggested next message in gray text in the Paseo composer, with a Tab hint and a lit light bulb above it](assets/composer.png)

*Illustration of the desktop composer. Press Tab to use the suggestion, or just type your own message.*

This is an independent community plugin. It is not affiliated with OpenAI and does not use OpenAI's own predictions feature, so suggestions [count toward your usage](#usage-limits).

Turn on the light bulb above a chat's composer. After a reply, the plugin asks Codex for one useful next message in the language and tone of the conversation. By default it looks for an unresolved part of your request. If there is nothing useful to add, the composer stays empty.

## Setup

Use Paseo 0.23.0 or later for both the app and daemon. Install the [Codex CLI](https://github.com/openai/codex) and sign in on the daemon machine. If you already use GPT through Codex in Paseo, you are ready. No API key is needed.

1. Turn on **Settings → Plugins → Enable plugins**. Plugins run without a sandbox, so install only code you trust.
2. On the daemon machine, run:

   ```bash
   paseo plugin install git:wlrudxo/paseo-next-move-suggestion
   ```

3. Approve the plugin on each device. Paseo asks again when the plugin’s app code changes. To personalize suggestions, ask “Set up Next Move Suggestion” in a new chat and allow the settings tool if prompted.
4. Turn on the light bulb above the composer in each chat where you want suggestions.

### For AI agents installing this

After installation, call `next_move_settings` with no arguments in a new chat. Keep an approved Paseo app connected to save.
Ask which project note to use (name one you find, such as `STATUS.md`) and whether to include a personal note about goals or preferences. Offer to adapt the prompt to the user’s language and tone.
Explain that selected text goes to the provider with each new suggestion thread and when it changes. Save only confirmed fields with the tool. Remind the user to turn on the bulb per chat.

## Usage limits

**On the $100/month ChatGPT Pro plan, 100 suggestions use about 0.4% of the weekly Codex limit (as of December 29, 2026).** At 100 suggestions a day, that is about 3% of the weekly limit.

Eligible chats include a short settings tool definition even with the bulb off. One reply in an enabled chat is one suggestion. This is our own estimate from 232 logged requests, not an official figure. We used GPT-6.3 Astra, mostly at high reasoning effort with reference documents. Expect a larger share on a smaller plan or with longer replies. A cheaper model lowers it the most.

## Use

- **Desktop and web:** press **Tab** in the empty composer to insert the suggestion, or **Esc** to dismiss it.
- **Small screens:** tap the suggestion or type a space.
- Type anything else to ignore it. The plugin never sends a message for you.

## Settings

Everything works without setup. Suggestions improve most when the model can read what you are working on. This is close to what we use:

| Setting | Example |
| --- | --- |
| Suggestion prompt | Built-in, or your own in your language |
| Always read | A short note about your goals and preferences, such as `~/notes/about-me.md` |
| Working folder | `STATUS.md`, where each project keeps its state and next steps. The nearest one is used. |
| Codex model | `gpt-6.3-astra` |
| Recent turns | 20 |
| Reasoning effort | High |

Find them in **Settings → Plugins → Next Move Suggestion**. By default no files are read. To pick documents by chat title, label or folder, see [advanced document rules](docs/details.md#advanced-document-rules).

## Privacy

Calling the settings tool shares settings, including file paths and prompts, with the chat model. It does not return document contents or conversation history.

Your messages, the final replies, the prompt and the documents you choose go to the model provider through your Codex CLI. The daemon machine keeps document copies, the last suggestion and usage logs unencrypted in `~/.paseo/plugin-data/next-move-suggestion/`. Removing the plugin does not delete that folder. [More on data flow](docs/details.md#cost-and-data-flow)

## Status

Tested the Paseo 0.23.0 web and desktop app bundles in headless Chromium on Windows. Native mobile, macOS and Linux are not verified yet.

[Details and development](docs/details.md) · [MIT license](LICENSE)
