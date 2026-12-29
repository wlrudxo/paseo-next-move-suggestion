import { SettingsError } from "./settings.ts";
import { hash, selectDocuments, readSources } from "./sources.ts";
import { schema, type Preferences } from "../shared/settings.ts";
import { config } from "./config.ts";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { lastRun, type LastRun, type ViewState } from "../shared/protocol.ts";
import { context, recent, type History, type PaseoApi } from "./context.ts";
import { home, session } from "./model.ts";
import { usage, type Usage } from "./usage.ts";
import { instructions } from "../shared/prompt.ts";

const file = (id: string) => join(home, hash(id) + ".json");
const blank = (): History => ({ thread: "", cursor: "", count: 0, tokens: 0 });
export type State = History & { enabled: boolean; version: string; scope?: string; last?: LastRun;
  // The answer already handled, and its suggestion until dismissed. Tabs, typing and reloads must not lose it.
  done?: { key: string; text: string; hidden?: boolean } };
export function load(id: string): State {
  try {
    if (existsSync(file(id))) {
      const s = JSON.parse(readFileSync(file(id), "utf8"));
      if (typeof s.enabled === "boolean" && typeof s.thread === "string" && (!s.thread || /^[a-f0-9-]{36}$/.test(s.thread)))
        return { ...s, last: lastRun.safeParse(s.last).data,
          done: typeof s.done?.key === "string" && typeof s.done.text === "string" ? s.done : undefined };
    }
  } catch { /* Unreadable switches default to off. */ }
  return { ...blank(), enabled: false, version: "" };
}
function save(id: string, state: State) {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const target = file(id);
  writeFileSync(target + ".part", JSON.stringify(state), { mode: 0o600 });
  renameSync(target + ".part", target);
}

type Viewer = { api: PaseoApi; push: (state: ViewState) => void; typing: boolean };
type Options = {
  state?: State;
  persist?: typeof save;
  runner?: ReturnType<typeof session>;
  delay?: number;
  sources?: typeof readSources;
  record?: (id: string, data: Usage) => void;
  preferences?: () => Promise<Preferences>;
};
export function room(id: string, {
  state = load(id), persist = save, runner, delay = config.quietMs, sources = readSources,
  record = persist === save ? usage : () => {},
  preferences = async () => schema.parse({}),
}: Options = {}) {
  let connection = runner;
  const viewers = new Map<string, Viewer>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let preparing: AbortController | undefined;
  let active: { controller: AbortController; turn: string; log: Usage } | undefined;
  let queued: { turn?: string } | undefined;
  let responding: string | null | undefined;
  let settingsError: string | undefined;
  let current: LastRun["result"] | undefined;
  let text = "", attempted = "", tries = 0;
  let idle = () => {};
  const view = (viewer: Viewer): ViewState => ({
    enabled: state.enabled, text: viewer.typing ? "" : text, last: state.last, current, settingsError,
    busy: !!active && !active.log.superseded && !active.log.dismissed,
  });
  const emit = () => viewers.forEach(v => v.push(view(v)));
  const ready = () => state.enabled && responding === undefined && viewers.size && ![...viewers.values()].some(v => v.typing);

  // Waiting and reading history are cheap to cancel. An issued model turn owns the
  // thread until completion, including when its suggestion has become obsolete.
  function clearWait() {
    clearTimeout(timer);
    queued = undefined;
    preparing?.abort();
    preparing = undefined;
  }
  function invalidate() {
    clearWait();
    if (active) active.log.superseded = true;
    current = undefined;
    text = "";
    emit();
  }
  function shutdown(reason: "off" | "archive" | "stop" | "idle") {
    clearWait();
    if (active) {
      active.log.end = reason;
      active.controller.abort();
      active = undefined;
    }
    connection?.close();
    current = undefined;
    text = "";
    emit();
  }

  async function generate(api: PaseoApi, controller: AbortController, turn?: string) {
    const { signal } = controller;
    const settings = await preferences();
    settingsError = undefined;
    if (signal.aborted) return;
    const version = hash(instructions(settings.prompt) + JSON.stringify(settings));
    const reset = state.version && state.version !== version ? "version" :
      state.count >= config.resetCalls ? "calls" : state.tokens >= config.resetTokens ? "tokens" : undefined;
    let old = reset ? blank() : state;
    const read = () => recent(api, id, settings.turns, old.thread ? old.cursor : "", signal);
    let page = await read();
    // Right after a reply, the host may still be recording the turn.
    for (let i = 0; turn && i < 5 && !signal.aborted && page?.rows.at(-1)?.turn !== turn; i++) {
      await sleep(config.settleMs);
      page = await read();
    }
    const last = page?.rows.at(-1);
    if (!page || !last || signal.aborted || !ready() || (turn && turn !== last.turn)) return;
    if (state.done?.key === last.key) {
      text = state.done.text;
      current = state.done.hidden ? undefined : state.last?.result;
      return;
    }
    // A kept suggestion shows at once. Pause only before a new request, so quick chat switching costs nothing.
    if (!turn) {
      await sleep(delay, undefined, { signal });
      if (!ready()) return;
    }
    const plan = await selectDocuments(page.snapshot, settings);
    if (signal.aborted || !ready()) return;
    const scope = hash(JSON.stringify(plan));
    if (old.thread && state.scope !== scope) old = blank();
    const documents = await sources(plan);
    if (signal.aborted || !ready()) return;
    tries = last.key === attempted ? tries + 1 : 1;
    if (tries > 2) return;
    const { thread, input } = context(page.rows, old, settings.turns, documents);
    const log: Usage = {
      start: Date.now(), mode: reset ?? (thread ? "resume" : old.thread ? "cursor" : old.cursor ? "unfinished" : "first"),
      end: "error", ms: 0, typed: false, away: false, superseded: false, dismissed: false,
    };
    // Only an actual failure or shutdown should leave an unfinished checkpoint.
    attempted = last.key;
    state = { ...blank(), enabled: true, version, cursor: last.key, last: state.last, done: state.done };
    persist(id, state);
    preparing = undefined;
    active = { controller, turn: last.turn, log };
    current = undefined;
    text = "";
    emit();
    try {
      if (!runner && (!connection || !thread)) {
        connection?.close();
        connection = session(settings);
      }
      const result = await connection!.run(thread, input, signal);
      if (signal.aborted) return;
      const { input: tokens, output, cached, reasoning, ms } = result.stats;
      Object.assign(log, { input: tokens, output, cached, reasoning, ms });
      const visible = !log.superseded && !log.dismissed;
      const outcome = result.text ? "suggested" : "none";
      state = { ...state, scope, documents, thread: result.thread, count: thread ? old.count + 1 : 1,
        last: { result: outcome, at: Date.now(), ms }, tokens: tokens + output,
        done: { key: last.key, text: visible ? result.text : "", hidden: !visible } };
      persist(id, state);
      log.end = "completed";
      if (visible) {
        current = outcome;
        text = result.text;
      }
    } finally {
      if (!log.ms) log.ms = Math.max(0, Date.now() - log.start);
      record(id, log);
    }
  }

  function start(turn?: string) {
    const viewer = viewers.values().next().value;
    if (!viewer || !ready()) return;
    if (active) {
      queued = { turn };
      return;
    }
    const job = preparing = new AbortController();
    const startTime = Date.now();
    void generate(viewer.api, job, turn).catch(error => {
      if (job.signal.aborted) return;
      if (error instanceof SettingsError) { settingsError = error.message; text = ""; }
      const at = Date.now();
      state = { ...state, last: { result: "error", at, ms: Math.max(0, at - startTime) } };
      if (!active?.log.superseded && !active?.log.dismissed) current = "error";
      try { persist(id, state); } catch { /* Still report the failure in this room. */ }
    }).finally(() => {
      if (preparing === job) preparing = undefined;
      if (job.signal.aborted) return;
      if (active?.controller === job) active = undefined;
      emit();
      if (!viewers.size) idle();
      else if (queued) {
        const next = queued;
        queued = undefined;
        start(next.turn);
      }
    });
  }
  function schedule(turn?: string) {
    if (active && !active.log.superseded && (!turn || turn === active.turn)) return;
    if (turn) invalidate();
    else clearWait();
    if (!ready()) return;
    if (turn) timer = setTimeout(() => start(turn), Math.min(delay, config.settleMs));
    else start();
  }
  return {
    schedule,
    settingsChanged() { if (preparing) schedule(); },
    begin(turn: string | null) {
      responding = turn;
      invalidate();
    },
    finish(turn: string | null, completed: boolean) {
      if (responding && turn && responding !== turn) return;
      responding = undefined;
      if (!completed || !turn) invalidate();
      if (completed) schedule(turn ?? undefined);
    },
    onIdle(callback: () => void) { idle = callback; },
    subscribe(key: string, viewer: Viewer) {
      viewers.set(key, viewer);
      viewer.push(view(viewer));
      if (viewers.size === 1 && state.enabled) schedule();
      return () => {
        if (viewers.get(key) !== viewer) return;
        viewers.delete(key);
        if (!viewers.size) {
          clearWait();
          if (active) active.log.away = true;
          else idle();
        } else if (viewer.typing && ready() && !text) schedule();
      };
    },
    action(key: string, kind: "on" | "off" | "typing" | "empty" | "dismiss") {
      const viewer = viewers.get(key);
      if (!viewer) return false;
      if (kind === "typing" || kind === "empty") {
        const wasTyping = viewer.typing;
        viewer.typing = kind === "typing";
        if (viewer.typing) {
          clearWait();
          if (active) active.log.typed = true;
          emit();
        } else if (wasTyping && ready()) {
          emit(); // Show the kept suggestion now. The delayed check only confirms it is current.
          schedule();
        }
      } else if (kind === "dismiss") {
        if (active?.log.superseded) return true;
        clearWait();
        if (active) active.log.dismissed = true;
        text = "";
        if (state.done?.text) {
          state = { ...state, done: { ...state.done, text: "" } };
          persist(id, state);
        }
        emit();
      } else {
        const enabled = kind === "on";
        if (state.enabled === enabled) return true;
        // Keep the thread and the last suggestion so an accidental off and on costs nothing.
        const next = { ...state, enabled };
        persist(id, next);
        state = next;
        attempted = "";
        if (enabled) { emit(); schedule(); }
        else shutdown("off");
      }
      return true;
    },
    stop(reason: "archive" | "stop" | "idle" = "stop") { viewers.clear(); shutdown(reason); },
  };
}
