import { defineAgentTool, type PluginServerContext, type PluginSettings } from "@getpaseo/plugin/server";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { defaultPrompt, fixedInstructions } from "../shared/prompt.ts";
import { schema, type Preferences } from "../shared/settings.ts";
import { saveRequest } from "../shared/protocol.ts";

const input = z.strictObject({
  documents: z.string(), workspace: z.string(), advanced: z.string(),
  model: z.string(), effort: z.string(), turns: z.number(), prompt: z.string(),
}).partial();

const guide = `Ask which ONE project note to use (suggest a file you find, such as STATUS.md),
whether to include a personal note, and whether to adapt the prompt to the user's language and tone.
Explain that selected text goes to the provider on new suggestion threads and changes. Save only agreed fields.
workspace: relative names, nearest single match. documents: absolute host paths. advanced: JSON rules. One entry per line.
Empty model uses Codex defaults. effort: low/medium/high/xhigh. turns: 1-100. fixedInstructions is read-only.
Keep an approved Paseo app connected to save. Remind the user to turn on the bulb per chat.`;

type Store = PluginSettings<typeof schema>;
type Save = (request: { values: Preferences; revision: string }) => Promise<void>;

export function setupTool(settings: Store, save: Save, managers: ReadonlySet<string>) {
  let revision: string | undefined;
  return defineAgentTool({
    name: "next_move_settings",
    description: "Only on request, read or change Next Move Suggestion settings. Call empty first. Confirm files with the user.",
    input,
    async execute(patch, { agent }) {
      if (!managers.has(agent.id) || agent.background || agent.parentAgentId) throw Error("Ask in a main chat as a host owner.");
      const state = await settings.read();
      if (state.status !== "ready") throw Error("Check plugin settings in Paseo.");
      if (!Object.keys(patch).length) {
        revision = state.revision;
        return { structuredContent: {
          ...state.values, prompt: state.values.prompt ?? defaultPrompt, defaultPrompt, fixedInstructions, guide,
        } };
      }
      if (revision !== state.revision) throw Error("Read current settings again before editing.");
      const result = schema.safeParse({ ...state.values, ...patch });
      if (!result.success) throw Error("Invalid settings: " + result.error.issues.map(i =>
        i.path.join(".") || "documents and advanced (32 entries total)").join(", "));
      if (!isDeepStrictEqual(result.data, state.values)) await save({ revision, values: result.data });
      const next = await settings.read();
      if (next.status !== "ready" || !isDeepStrictEqual(next.values, result.data))
        throw Error("Save not confirmed. Check the Paseo connection and read settings again.");
      revision = next.revision;
      return { structuredContent: next.values };
    },
  });
}

// Paseo 0.23 only exposes read/subscribe on the server. An approved app submits
// the same revision-checked write as the settings screen. Wait for the host's confirmation.
export function registerSetup(server: PluginServerContext, settings: Store, managers: ReadonlySet<string>) {
  const apps = new Set<Save>();
  server.handle(saveRequest, (_, { push }) => {
    apps.add(push);
    return () => { apps.delete(push); };
  });
  const save: Save = async request => {
    const app = [...apps].at(-1);
    if (!app) throw Error("Open Paseo and approve Next Move Suggestion before saving.");
    let done!: () => void;
    const saved = new Promise<void>(resolve => { done = resolve; });
    const off = settings.subscribe(done);
    const timer = setTimeout(done, 8000);
    try { await app(request); await saved; }
    finally { clearTimeout(timer); await off(); }
  };
  return server.addHook("agent.open.before", async ({ request }, { account, origin }) => {
    if (request.background || request.labels["paseo.parent-agent-id"] || request.purpose !== "interactive" ||
        !request.capabilities.tools || origin.scheduleId || !account.permissions.includes("daemon.manage")) return;
    return { ...request, tools: [...request.tools, setupTool(settings, save, managers)] };
  });
}
