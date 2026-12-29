import { registerSetup } from "./server/setup.ts";
import { preferences } from "./shared/settings.ts";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { room } from "./server/room.ts";
import { action, watch } from "./shared/protocol.ts";

export default function contribute(server: PluginServerContext) {
  const rooms = new Map<string, ReturnType<typeof room>>();
  const settings = server.registerSettings(preferences);
  const read = async () => {
    const state = await settings.read();
    if (state.status !== "ready") throw Error("Invalid settings");
    return state.values;
  };
  const unsubscribeSettings = settings.subscribe(() => rooms.forEach(r => r.settingsChanged()));
  const drop = (id: string, reason: "archive" | "stop" | "idle") => {
    rooms.get(id)?.stop(reason);
    rooms.delete(id);
  };
  server.handle(watch, ({ agentId, viewer }, { paseo, push }) => {
    const r = rooms.get(agentId) ?? room(agentId, { preferences: read });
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
  const managers = new Set<string>();
  const hooks = [
    registerSetup(server, settings, managers),
    server.addHook("agent.turn.before", async ({ agent, turnId }, { account, origin }) => {
      if (account.permissions.includes("daemon.manage") && !origin.agentId && !origin.scheduleId)
        managers.add(agent.id);
      else managers.delete(agent.id);
      rooms.get(agent.id)?.begin(turnId);
    }),
    server.addHook("agent.turn.after", async ({ agent, outcome, turnId }) => {
      managers.delete(agent.id);
      rooms.get(agent.id)?.finish(turnId, outcome.kind === "completed");
    }),
    server.addHook("agent.archive.after", async ({ agent }) => drop(agent.id, "archive")),
  ];
  return () => {
    void unsubscribeSettings();
    for (const remove of hooks) void remove();
    for (const id of rooms.keys()) drop(id, "stop");
  };
}
