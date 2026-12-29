import { SettingsError } from "../server/settings.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import type { PaseoApi } from "../server/context.ts";
import { collect } from "../server/dialogue.ts";
import { context } from "../server/context.ts";
import { parse } from "../server/model.ts";
import { room, type State } from "../server/room.ts";
import { updates } from "../server/sources.ts";
import type { ViewState } from "../shared/protocol.ts";
import { status } from "../client/status.ts";

function pair(turnId: string, user = "어디지?", answer = "여기야") {
  return [
    { type: "user_message", text: user, clientMessageId: "draft" },
    { type: "assistant_message", text: "진행" },
    { type: "tool_call", text: "hidden" },
    { type: "assistant_message", text: answer },
  ].map((item, seqStart) => ({ item, turnId, seqStart }));
}
test("Collect direct messages and final replies, omitting automation", () => {
  const long = "가".repeat(9000);
  const entries = [...pair("a", "뭐지?<system-reminder>hidden", long),
    ...pair("b", "hidden<paseo-message />", "완료"), ...pair("c","<hook_context>hidden", "요약")];
  const rows = collect(entries, true);
  assert.deepEqual(rows.map(s => s.user), [["뭐지?"], [], []]);
  assert.deepEqual(rows.map(s => s.assistant), [long, "완료", "요약"]);
  assert.equal(collect(entries).some(s => s.turn === "b"), false);
});
test("Start with the selected window, resume with deltas and reset on limits", () => {
  const rows = collect(Array.from({ length: 24 }, (_, i) => pair(String(i))).flat());
  const h = { cursor: "", thread: "", count: 0, tokens: 0 };
  assert.equal(JSON.parse(context(rows, h, 20).input).dialogue.length, 20);
  const documents = { doc: "그대로" };
  const warm = { ...h, thread: "thread", cursor: rows.at(-2)!.key, documents };
  assert.equal(JSON.parse(context(rows, warm, 20).input).dialogue.length, 1);
  assert.equal(context(rows, warm, 20).thread, "thread");
  assert.equal(JSON.parse(context(rows, warm, 20, documents).input).context, undefined);
  for (const reset of [{ tokens: 96000 }, { count: 80 }, { cursor: "lost" }]) {
    const fresh = context(rows, { ...warm, ...reset }, 20, documents);
    assert.equal(fresh.thread, "");
    assert.deepEqual(JSON.parse(fresh.input).context, documents);
  }
});
test("Locate edits without headings, handle moves and fall back to full text", () => {
  const long = "긴 문장".repeat(150);
  const before = { doc: ["처음", long, "둘", "셋", "끝"].join("\n") };
  const edit = (...lines: string[]) => updates(before, { doc: lines.join("\n") }).doc;
  assert.deepEqual(edit("처음", long, "둘", "삼", "끝"), [{ at: "둘", remove: ["셋"], insert: ["삼"] }]);
  assert.deepEqual(edit("처음", long, "끝"), [{ at: long.slice(0, 80), remove: ["둘", "셋"] }]);
  assert.deepEqual(edit(long, "둘", "셋", "끝", "처음"), [
    { remove: ["처음"] }, { at: "끝", insert: ["처음"] },
  ]);
  assert.equal(edit("다른 문서"), "다른 문서");
  assert.deepEqual(updates(before, {}), { doc: null });
  assert.deepEqual(updates({}, before), before);
});
test("Disambiguate headings and shorten only long removals", () => {
  const short = "가".repeat(180), long = short + "끝", added = "나".repeat(250);
  const doc = (lines: string[]) => ({ doc: [
    "## 행사", "### 오전", short, long, "### 오후", ...lines, "공통".repeat(300),
  ].join("\n") });
  assert.deepEqual(updates(doc([short, long]), doc([added])).doc, [{
    at: "## 행사 / ### 오후", remove: [short, long.slice(0, 120) + "…" + long.slice(-30)], insert: [added],
  }]);
});
test("Validate a single draft and preserve long answers", () => {
  const suggestion = "진짜?\n" + "긴 내용".repeat(100);
  assert.equal(parse(JSON.stringify({ suggestion })), suggestion);
  for (const suggestion of ["ㄱㄱ", null]) assert.equal(parse(JSON.stringify({ suggestion })), "");
  for (const invalid of ["대안 2개", "{}", '{"suggestion":false}', '{"suggestion":{}}'])
    assert.throws(() => parse(invalid));
});
test("Start off, coalesce turns and cancel an active request on switch-off", async () => {
  const entries = pair("a");
  const api = { agents: { ref: () => ({
    refresh: async () => ({ agent: { status: "idle", pendingPermissions: [] } }),
    timeline: { refetch: async () => ({ entries }) },
  }) } } as unknown as PaseoApi;
  const calls: AbortSignal[] = [];
  let view: ViewState = { enabled: false, text: "", busy: false };
  const r = room("test", { state: { enabled: false, thread: "", cursor: "", version: "", tokens: 0, count: 0 },
    persist: () => {}, runner: { close() {}, run: async (_, input, signal) => {
      calls.push(signal);
      if (calls.length === 2) await new Promise(resolve => signal.addEventListener("abort", resolve));
      return { thread: "thread", text: "다음?", stats: { input: 4, output: 1, cached: 0, reasoning: 0, ms: 1 } };
    } }, delay: 5, sources: async () => ({}) });
  const remove = r.subscribe("v", { api, typing: false, push: v => { view = v; } });
  r.schedule("a");
  await wait(20);
  assert.equal(calls.length, 0);
  r.action("v", "on");
  r.begin("b");
  entries.push(...pair("b"));
  r.finish("b", true);
  await wait(30);
  assert.equal(view.text, "다음?");
  const last = view.last;
  assert.equal(last?.result, "suggested");
  r.action("v", "dismiss");
  assert.equal(view.text, "");
  assert.deepEqual(view.last, last);
  r.schedule("b");
  await wait(20);
  assert.equal(calls.length, 1);
  entries.push(...pair("c"));
  r.schedule("c");
  await wait(20);
  assert.equal(status(view, false).badge, "busy");
  r.action("v", "typing");
  await wait(5);
  assert.equal(calls[1].aborted, false);
  assert.equal(view.text, "");
  assert.equal(status(view, false).badge, "busy");
  assert.deepEqual(view.last, last);
  r.action("v", "off");
  assert.equal(calls[1].aborted, true);
  assert.equal(status(view, false).on, false);
  assert.equal(status(view, false).badge, undefined);
  remove();
  r.stop();
});

test("Distinguish no suggestion from failure and restore the last result", async () => {
  const entries = pair("first");
  const api = { agents: { ref: () => ({
    refresh: async () => ({ agent: { status: "idle", pendingPermissions: [] } }),
    timeline: { refetch: async () => ({ entries }) },
  }) } } as unknown as PaseoApi;
  let saved: State | undefined;
  let calls = 0;
  const make = () => room("test", { state: saved ?? {
    enabled: true, thread: "", cursor: "", version: "", tokens: 0, count: 0,
  }, persist: (_, s) => { saved = JSON.parse(JSON.stringify(s)); }, runner: {
    close() {}, async run() {
      calls++;
      if (calls === 2) throw new Error("연결 오류");
      return { thread: "thread", text: calls === 1 ? "" : "새 제안",
        stats: { input: 1, output: 1, cached: 0, reasoning: 0, ms: 3040 } };
    },
  }, delay: 1, sources: async () => ({}) });
  const views: ViewState[] = [];
  const viewer = { api, typing: false, push: (v: ViewState) => { views.push(v); } };
  const current = () => status(views.at(-1), false, false, "ko");
  const r = make();
  r.subscribe("v", viewer);
  assert.equal(current().badge, undefined);
  await wait(25);
  assert.ok(views.some(v => v.busy));
  assert.equal(current().badge, "none");
  assert.match(current().title, / 켜짐$/m);
  assert.match(current().title, /마지막 실행 .*\d\d:\d\d:\d\d · 제안 없음 · 3\.0초/);
  r.stop();
  const resumed = make();
  resumed.subscribe("v", viewer);
  await wait(25);
  assert.equal(calls, 1);
  assert.equal(current().badge, "none");
  entries.push(...pair("second"));
  resumed.schedule("second");
  await wait(25);
  assert.equal(current().badge, "error");
  assert.equal(current().on, true);
  entries.push(...pair("third"));
  resumed.schedule("third");
  await wait(25);
  assert.equal(current().badge, "suggested");
  assert.equal(views.at(-1)?.text, "새 제안");
  assert.equal(saved?.done?.text, "새 제안");
  resumed.stop();
});

test("Restore after tab changes, clearing input and reload, except after Escape", async () => {
  const entries = pair("a");
  const api = { agents: { ref: () => ({
    refresh: async () => ({ agent: { status: "idle", pendingPermissions: [] } }),
    timeline: { refetch: async () => ({ entries }) },
  }) } } as unknown as PaseoApi;
  let saved: State | undefined;
  let calls = 0;
  let view: ViewState = { enabled: false, text: "", busy: false };
  const runner = { close() {}, run: async (_: string, __: string, signal: AbortSignal) => {
    calls++;
    assert.equal(signal.aborted, false);
    return { thread: "thread", text: "다음?", stats: { input: 4, output: 1, cached: 0, reasoning: 0, ms: 1 } };
  } };
  const open = (state: State, delay = 5) =>
    room("test", { state, persist: (_, s) => { saved = s; }, runner, delay, sources: async () => ({}) });
  const viewer = () => ({ api, typing: false, push: (v: ViewState) => { view = v; } });
  let r = open({ enabled: true, thread: "", cursor: "", version: "", tokens: 0, count: 0 });
  let remove = r.subscribe("v", viewer());
  await wait(20);
  assert.equal(calls, 1);
  r.action("v", "typing");
  r.action("v", "empty");
  await wait(20);
  assert.equal(calls, 1);
  assert.equal(view.text, "다음?");
  r.action("v", "typing");
  assert.equal(view.text, "");
  r.action("v", "empty");
  assert.equal(view.text, "다음?"); // Without waiting for the delayed check.
  await wait(20);
  assert.equal(view.text, "다음?");
  remove();
  remove = r.subscribe("w", viewer());
  await wait(20);
  assert.equal(view.text, "다음?");
  r.stop();
  assert.ok(saved);
  r = open(saved, 10_000); // Reopening does not wait for the pause before a new request.
  remove = r.subscribe("v", viewer());
  await wait(20);
  assert.equal(view.text, "다음?");
  assert.equal(calls, 1);
  r.action("v", "dismiss");
  r.action("v", "empty");
  await wait(20);
  assert.equal(view.text, "");
  assert.equal(calls, 1);
  remove();
  r.stop();
});

function controlled(sources: typeof import("../server/sources.ts").readSources = async () => ({}), initial?: State, preferences?: () => Promise<import('../shared/settings.ts').Preferences>) {
  const entries = pair("A");
  const api = { agents: { ref: () => ({
    refresh: async () => ({ agent: { status: "idle", pendingPermissions: [] } }),
    timeline: { refetch: async () => ({ entries }) },
  }) } } as unknown as PaseoApi;
  const calls: { thread: string; input: string; signal: AbortSignal; finish: (answer: string) => void }[] = [];
  const logs: import("../server/usage.ts").Usage[] = [];
  let view: ViewState = { enabled: false, text: "", busy: false };
  let idle = 0;
  let saved = initial;
  const r = room("test", { state: initial ?? { enabled: true, thread: "", cursor: "", version: "", tokens: 0, count: 0 },
    persist: (_, s) => { saved = JSON.parse(JSON.stringify(s)); }, runner: { close() {}, run: async (thread, input, signal) => {
      const answer = await new Promise<string>(finish => calls.push({ thread, input, signal, finish }));
      if (answer === "fail") throw Error("failure");
      return { thread: "warm", text: answer, stats: { input: 500, cached: 400, output: 5, reasoning: 1, ms: 25 } };
    } }, delay: 5, sources, preferences, record: (_, data) => logs.push(data) });
  r.onIdle(() => idle++);
  const open = () => r.subscribe("v", { api, typing: false, push: v => { view = v; } });
  const complete = (id: string) => {
    entries.push(...pair(id, id, id));
    r.finish(id, true);
  };
  return { r, calls, logs, open, complete, saved: () => saved, idle: () => idle, view: () => view, badge: () => status(view, false).badge };
}

test("Reset legacy checkpoints and advance document snapshots only on success", async () => {
  const legacy = { enabled: true, thread: "old", cursor: collect(pair("A"))[0].key, version: "old",
    tokens: 20, count: 1, digests: { doc: "old" } };
  let line = "봄";
  const read = async () => ({ doc: "공통".repeat(100) + "\n" + line });
  const h = controlled(read, legacy);
  h.open();
  await wait(20);
  assert.equal(h.calls[0].thread, "");
  const first = await read();
  assert.deepEqual(JSON.parse(h.calls[0].input).context, first);
  line = "여름";
  h.calls[0].finish("");
  await wait(10);
  assert.deepEqual(h.saved()?.documents, first);
  h.complete("B");
  await wait(20);
  assert.equal(h.calls[1].thread, "warm");
  assert.deepEqual(JSON.parse(h.calls[1].input).context.doc, [{ at: "공통".repeat(40), remove: ["봄"], insert: ["여름"] }]);
  assert.equal(h.saved()?.documents, undefined);
  h.calls[1].finish("fail");
  await wait(10);
  assert.equal(h.saved()?.thread, "");
  line = "가을";
  h.complete("C");
  await wait(20);
  assert.equal(h.calls[2].thread, "");
  assert.deepEqual(JSON.parse(h.calls[2].input).context, await read());
  h.calls[2].finish("");
  await wait(10);
  assert.deepEqual(h.saved()?.documents, await read());
  assert.ok(!JSON.stringify(h.logs).includes("공통"));
  h.r.stop();
});

test("Cancel while waiting but finish in-flight work while typing", async () => {
  const h = controlled();
  h.open();
  h.r.action("v", "typing");
  await wait(20);
  assert.equal(h.calls.length, 0);
  h.r.action("v", "empty");
  await wait(20);
  h.r.action("v", "typing");
  h.calls[0].finish("제안 A");
  await wait(10);
  assert.equal(h.view().text, "");
  assert.equal(h.badge(), "suggested");
  assert.equal(h.logs[0].typed, true);
  h.r.action("v", "empty");
  await wait(20);
  assert.equal(h.view().text, "제안 A");
  assert.equal(h.calls.length, 1);
  assert.equal(status(h.view(), false, true).badge, undefined);
  h.r.begin("B");
  assert.equal(h.badge(), undefined);
  assert.match(status(h.view(), false).title, /Last run.*Draft ready/);
  h.r.stop();
});

test("Suppress stale results and queue the latest answer with all intervening turns", async () => {
  const h = controlled();
  h.open();
  await wait(20);
  h.r.action("v", "typing");
  h.r.action("v", "empty");
  h.r.begin("B");
  assert.equal(h.badge(), undefined);
  h.complete("B");
  await wait(20);
  h.r.begin("C");
  h.complete("C");
  await wait(20);
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].signal.aborted, false);
  h.calls[0].finish("과거");
  await wait(10);
  assert.equal(h.calls.length, 2);
  assert.equal(h.view().text, "");
  assert.equal(h.calls[1].thread, "warm");
  assert.deepEqual(JSON.parse(h.calls[1].input).dialogue.map((d: {assistant:string}) => d.assistant), ["B", "C"]);
  h.calls[1].finish("최신");
  await wait(10);
  assert.equal(h.view().text, "최신");
  assert.deepEqual(h.logs.map(l => [l.mode, l.superseded, l.cached]), [["first", true, 400], ["resume", false, 400]]);
  h.r.stop();
});

test("Hide a late draft even if the following turn is cancelled", async () => {
  const h = controlled();
  h.open();
  await wait(20);
  h.r.begin("B");
  h.calls[0].finish("과거");
  await wait(10);
  assert.equal(h.badge(), undefined);
  assert.equal(h.view().text, "");
  h.r.finish("B", false);
  assert.equal(h.badge(), undefined);
  h.r.stop();
});

test("Finish after leaving the tab and avoid duplicate calls on return", async () => {
  const h = controlled();
  const leave = h.open();
  await wait(20);
  leave();
  assert.equal(h.idle(), 0);
  const again = h.open();
  await wait(15);
  assert.equal(h.calls.length, 1);
  h.calls[0].finish("첫 제안");
  await wait(10);
  assert.equal(h.view().text, "첫 제안");
  h.r.begin("B");
  h.complete("B");
  await wait(20);
  again();
  h.calls[1].finish("둘째 제안");
  await wait(10);
  assert.equal(h.idle(), 1);
  assert.equal(h.logs[1].away, true);
  h.r.stop();
});

test("Recover after failure and ignore results from a cancelled request", async () => {
  const h = controlled();
  h.open();
  await wait(20);
  h.r.begin("B");
  h.complete("B");
  await wait(20);
  h.calls[0].finish("fail");
  await wait(10);
  assert.equal(h.calls[1].thread, "");
  h.r.action("v", "off");
  h.r.action("v", "on");
  await wait(20);
  h.calls[1].finish("이전");
  await wait(10);
  assert.equal(h.badge(), "busy");
  assert.equal(h.view().text, "");
  h.calls[2].finish("");
  await wait(10);
  assert.equal(h.badge(), "none");
  assert.equal(h.logs[1].mode, "unfinished");
  assert.equal(h.logs[1].end, "off");
  h.r.stop();
});

test("Keep the thread and draft across off and on", async () => {
  const h = controlled();
  h.open();
  await wait(20);
  h.calls[0].finish("이어서");
  await wait(10);
  h.r.action("v", "off");
  assert.equal(h.view().text, "");
  h.r.action("v", "on");
  await wait(20);
  assert.equal(h.calls.length, 1);
  assert.equal(h.view().text, "이어서");
  assert.equal(h.badge(), "suggested");
  h.r.begin(null);
  h.complete("B");
  await wait(20);
  assert.equal(h.calls[1].thread, "warm");
  h.r.stop();
});

test("Dismiss an in-flight draft without discarding the thread", async () => {
  const h = controlled();
  h.open();
  await wait(20);
  h.r.action("v", "dismiss");
  h.calls[0].finish("숨기기");
  await wait(15);
  assert.equal(h.view().text, "");
  assert.equal(h.badge(), undefined);
  h.r.begin(null);
  h.complete("B");
  await wait(20);
  assert.equal(h.calls[1].thread, "warm");
  h.calls[1].finish("새 제안");
  await wait(10);
  assert.equal(h.view().text, "새 제안");
  h.r.stop();
});

test("Apply saved settings on the next answer without replaying or resuming old context", async () => {
  const { schema } = await import("../shared/settings.ts");
  let prefs = schema.parse({ documents: "~/notes.md" });
  const h = controlled(async (plan): Promise<Record<string, string>> => plan.length ? { note: "old text" } : {}, undefined, async () => prefs);
  h.open();
  await wait(20);
  h.calls[0].finish("Draft");
  await wait(15);
  prefs = schema.parse({ turns: 1, prompt: "Use plain words." });
  h.r.settingsChanged();
  h.complete("B");
  await wait(20);
  assert.equal(h.calls[1].thread, "");
  assert.deepEqual(JSON.parse(h.calls[1].input), { dialogue: [{ user: ["B"], assistant: "B" }] });
  h.calls[1].finish("");
  await wait(10);
  assert.equal(h.logs[1].mode, "version");
  h.r.stop();
});

test("Changing only the prompt starts a new thread on the next reply", async () => {
  const { schema } = await import("../shared/settings.ts");
  let prefs = schema.parse({});
  const h = controlled(undefined, undefined, async () => prefs);
  h.open();
  await wait(20);
  h.calls[0].finish("Draft");
  await wait(10);
  prefs = schema.parse({ prompt: "Ask for one missing number." });
  h.r.settingsChanged();
  h.complete("B");
  await wait(20);
  assert.equal(h.calls[1].thread, "");
  assert.equal(JSON.parse(h.calls[1].input).dialogue.length, 2);
  h.calls[1].finish("Which number?");
  await wait(10);
  assert.equal(h.logs[1].mode, "version");
  h.complete("C");
  await wait(20);
  assert.equal(h.calls[2].thread, "warm");
  h.calls[2].finish("");
  await wait(10);
  h.r.stop();
});

test("Invalid settings stop generation and identify the field on the bulb", async () => {
  const h = controlled(undefined, undefined, async () => { throw new SettingsError("settings.json · turns"); });
  h.open();
  await wait(25);
  assert.equal(h.calls.length, 0);
  assert.equal(h.badge(), "error");
  assert.match(status(h.view(), false).title, /settings.json · turns/);
  h.r.stop();
});

test("Read again when the host is still recording the finished turn", async () => {
  let reads = 0, calls = 0;
  const api = { agents: { ref: () => ({
    refresh: async () => ({ agent: { status: ++reads === 2 ? "running" : "idle", pendingPermissions: [] } }),
    timeline: { refetch: async () => ({ entries: reads > 2 ? [...pair("A"), ...pair("B")] : pair("A") }) },
  }) } } as unknown as PaseoApi;
  const r = room("test", { state: { enabled: true, thread: "", cursor: "", version: "", tokens: 0, count: 0 },
    persist: () => {}, delay: 5, sources: async () => ({}), runner: { close() {}, run: async () => {
      calls++;
      return { thread: "warm", text: "다음?", stats: { input: 1, cached: 0, output: 1, reasoning: 0, ms: 1 } };
    } } });
  r.subscribe("v", { api, typing: false, push: () => {} });
  await wait(20);
  assert.equal(calls, 1);
  r.begin("B");
  r.finish("B", true);
  await wait(50);
  assert.equal(calls, 1);
  await wait(250);
  assert.equal(calls, 2);
  r.stop();
});
