import { config } from "./config.ts";
import { updates, type Documents } from "./sources.ts";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { collect, type Scene } from "./dialogue.ts";

// Paseo installs from Git without node_modules, so take the client type from the SDK it supplies.
export type PaseoApi = PluginHandlerContext["paseo"];

export type History = { thread: string; cursor: string; tokens: number; count: number; documents?: Documents };
export function context(rows: Scene[], history: History, n: number, documents: Documents = {}) {
  const index = rows.findIndex(row => row.key === history.cursor);
  const resume = history.thread && index >= 0 && history.tokens < config.resetTokens && history.count < config.resetCalls;
  const fresh = resume ? rows.slice(index + 1) : rows.slice(-n);
  const dialogue = fresh.map(({ user, assistant }) => ({ user, assistant }));
  const changes = resume && history.documents ? updates(history.documents, documents) : documents;
  const extra = Object.keys(changes).length ? { context: changes } : {};
  return { thread: resume ? history.thread : "", input: JSON.stringify({ ...extra, dialogue }) };
}

export async function recent(api: PaseoApi, id: string, n: number, cursor: string, signal: AbortSignal) {
  const ref = api.agents.ref(id);
  const snapshot = (await ref.refresh())?.agent;
  if (signal.aborted || !snapshot || snapshot.background || snapshot.archivedAt ||
      snapshot.activeTurn || snapshot.status !== "idle" || snapshot.pendingPermissions.length) return;
  let page = await ref.timeline.refetch({ direction: "tail", limit: 100, wholeTurns: true });
  const tail = page.entries.findLast(e => e.turnId)?.turnId;
  let rows = collect(page.entries, true);
  // Fetch whole turns, not a fixed number of tool events. Stop early for a warm thread.
  while (!signal.aborted && page.hasOlder && page.startCursor && rows.length < n &&
         !rows.some(r => r.key === cursor)) {
    const prev = await ref.timeline.refetch({
      direction: "before", cursor: page.startCursor, limit: 200, wholeTurns: true,
    });
    if (!prev.entries.length || prev.entries[0].seqStart >= page.entries[0].seqStart) break;
    rows = collect(prev.entries, true).concat(rows);
    page = prev;
  }
  if (!signal.aborted && tail && rows.at(-1)?.turn === tail) return { rows, snapshot };
}
