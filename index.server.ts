import { settingsFile, SettingsError } from "./server/settings.ts";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { room } from "./server/room.ts";
import { action, watch, settings } from "./shared/protocol.ts";

export default function contribute(server: PluginServerContext) {
  const rooms = new Map<string, ReturnType<typeof room>>();
  const file = settingsFile(server.dataDir);
  server.handle(settings, input => {
    try {
      if (!("base" in input)) return { values: file.read() };
      const values = file.save(input.base, input.values);
      rooms.forEach(r => r.settingsChanged());
      return { values };
    } catch (err) {
      return { error: err instanceof SettingsError ? err.message : "settings.json · I/O" };
    }
  });
  const drop = (id: string, reason: "archive" | "stop" | "idle") => {
    rooms.get(id)?.stop(reason);
    rooms.delete(id);
  };
  server.handle(watch, ({ agentId, viewer }, { paseo, push }) => {
    const r = rooms.get(agentId) ?? room(agentId, { preferences: async () => file.read() });
    rooms.set(agentId, r);
    const unsubscribe = r.subscribe(viewer, {
      api: paseo, typing: false, push: v => void push(v).catch(() => {}),
    });
    r.onIdle(() => {
      if (rooms.get(agentId) === r) drop(agentId, "idle");
    });
    return unsubscribe;
  });
  server.handle(action, ({ agentId, viewer, kind }) => rooms.get(agentId)?.action(viewer, kind) ?? false);
  const hooks = [
    server.addHook("agent.turn.before", async ({ agent, turnId }) => rooms.get(agent.id)?.begin(turnId)),
    server.addHook("agent.turn.after", async ({ agent, outcome, turnId }) => {
      rooms.get(agent.id)?.finish(turnId, outcome.kind === "completed");
    }),
    server.addHook("agent.archive.after", async ({ agent }) => drop(agent.id, "archive")),
  ];
  return () => {
    for (const remove of hooks) void remove();
    for (const id of rooms.keys()) drop(id, "stop");
  };
}
