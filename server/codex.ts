import { findCodex } from "./executable.ts";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
const disabled = [
  "apps",
  "plugins",
  "hooks",
  "memories",
  "shell_tool",
  "unified_exec",
  "multi_agent",
  "computer_use",
  "image_generation",
  "sleep_tool",
  "view_image",
];
const conf = [
  'web_search="disabled"',
  "project_doc_max_bytes=0",
  "agents.enabled=false",
  "tools.update_plan.enabled=false",
  "skills.include_instructions=false",
  "skills.bundled.enabled=false",
  "include_environment_context=false",
  "include_apps_instructions=false",
  "include_collaboration_mode_instructions=false",
  "include_permissions_instructions=false",
  'approval_policy="never"',
  "suppress_unstable_features_warning=true",
];
export type Stats = { input: number; cached: number; output: number; reasoning: number; ms: number };
type Options = {
  model: string;
  home: string;
  name: string;
  effort: string;
  instructions: string;
  parse: (answer: string) => string;
};
function launch(cwd: string, effort: string) {
  mkdirSync(cwd, { recursive: true, mode: 0o700 });
  const exe = findCodex();
  const args = [
    "app-server", "--listen", "stdio://",
    ...disabled.flatMap(f => ["--disable", f]),
    "--enable", "skip_host_skill_discovery",
    "-c", `model_reasoning_effort="${effort}"`,
    ...conf.flatMap(k => ["-c", k]),
  ];
  const env = { ...process.env };
  for (const k in env)
    if (/^(PASEO_|CODEX_(THREAD|SESSION|TOOL_CALL)_ID|NODE_OPTIONS$|OPENAI_API_KEY$)/i.test(k))
      delete env[k];
  return spawn(exe, args, { cwd, env, windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
}

type Pending = { resolve: (value: any) => void; reject: (error: Error) => void };
type Reply = { answer: string; stats: Stats; delivered: number };

// One stdio process per active room. Never reuse a process across rooms.
// The thread is durable, the idle process is not.
class Connection {
  proc: ReturnType<typeof launch>;
  options: Options;
  private seq = 0;
  private pending = new Map<number, Pending>();
  private notices?: (method: string, params: any) => void;
  private failed?: (error: Error) => void;
  thread = "";
  closed = false;
  constructor(options: Options) {
    this.options = options;
    this.proc = launch(join(options.home, "empty"), options.effort);
    const lines = createInterface({ input: this.proc.stdout, crlfDelay: Infinity });
    this.proc.once("error", this.close);
    this.proc.once("close", this.close);
    this.proc.stdin.on("error", this.close);
    lines.on("error", this.close);
    lines.on("line", line => {
      if (this.closed) return;
      try {
        const msg = JSON.parse(line);
        if (msg.method && msg.id != null) {
          // A reader never grants requests from the model or opens a tool approval UI.
          this.proc.stdin.write(JSON.stringify({ id: msg.id, error: { code: -32601, message: "Unavailable" } }) + "\n");
        } else if (msg.id != null) {
          const req = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) req?.reject(new Error("Codex RPC rejected"));
          else req?.resolve(msg.result);
        } else if (msg.method) this.notices?.(msg.method, msg.params);
      } catch { this.close(); }
    });
  }
  close = () => {
    if (this.closed) return;
    this.closed = true;
    const error = new Error("Codex disconnected");
    for (const req of this.pending.values()) req.reject(error);
    this.pending.clear();
    this.failed?.(error);
    this.proc.stdin.end();
    if (this.proc.exitCode === null) this.proc.kill();
  };
  private rpc(method: string, params: object): Promise<any> {
    if (this.closed) return Promise.reject(new Error("Codex closed"));
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.proc.stdin.write(JSON.stringify({ id, method, params }) + "\n");
    });
  }
  async open(thread: string) {
    await this.rpc("initialize", {
      clientInfo: { name: this.options.name, version: "1.0.0" },
    });
    this.proc.stdin.write('{"method":"initialized"}\n');
    // app-server, unlike exec, reads the host config. Turn off configured MCPs
    // for this thread without modifying the user's Codex settings.
    const cfg = await this.rpc("config/read", { includeLayers: false });
    const servers = Object.keys(cfg.config?.mcp_servers ?? {});
    const config = { mcp_servers: Object.fromEntries(servers.map(k => [k, { enabled: false }])) };
    const res = await this.rpc(thread ? "thread/resume" : "thread/start", {
      ...(thread ? { threadId: thread, excludeTurns: true } : {}),
      cwd: join(this.options.home, "empty"), model: this.options.model || undefined, approvalPolicy: "never", sandbox: "read-only", config,
      developerInstructions: this.options.instructions,
    });
    this.thread = res.thread.id;
    if (!/^[a-f0-9-]{36}$/.test(this.thread) || (thread && this.thread !== thread))
      throw Error("Wrong thread");
  }
  async turn(text: string): Promise<Reply> {
    const threadId = this.thread;
    let answer = "", turnId = "", finished = false, delivered = 0;
    const stats: Stats = { input: 0, cached: 0, output: 0, reasoning: 0, ms: 0 };
    try {
      return await new Promise<Reply>((resolve, reject) => {
        this.failed = reject;
        this.notices = (method, p) => {
          if (p?.threadId !== threadId || finished) return;
          const id = p.turnId ?? p.turn?.id;
          if (turnId && id && turnId !== id) return;
          if (method === "turn/started") turnId = p.turn.id;
          if (method === "item/completed" && p.item.type === "userMessage") delivered++;
          if (method === "item/started" && /toolCall|commandExecution|fileChange|webSearch|imageGeneration/i.test(p.item.type))
            return reject(new Error("Unexpected tool"));
          if (method === "item/completed" && p.item.type === "agentMessage" && p.item.phase !== "commentary")
            answer = p.item.text;
          // A resumed thread may replay its previous usage before turn/started.
          if (method === "thread/tokenUsage/updated" && turnId && p.turnId === turnId) {
            const u = p.tokenUsage.last;
            stats.input += u.inputTokens;
            stats.cached += u.cachedInputTokens;
            stats.output += u.outputTokens;
            stats.reasoning += u.reasoningOutputTokens ?? 0;
          }
          if (method === "turn/completed") {
            finished = true;
            if (p.turn.status !== "completed" || !delivered) reject(new Error("Unfinished turn"));
            else resolve({ answer, stats, delivered });
          }
        };
        this.rpc("turn/start", {
          threadId, effort: this.options.effort,
          input: [{ type: "text", text, text_elements: [] }],
        }).then(({ turn }) => { if (!finished) turnId = turn.id; }).catch(reject);
      });
    } finally {
      finished = true;
      this.failed = undefined;
      this.notices = undefined;
    }
  }
}

export function createSession(options: Options) {
  const { parse } = options;
  let conn: Connection | undefined;
  let idle: ReturnType<typeof setTimeout> | undefined;
  const close = () => {
    clearTimeout(idle);
    conn?.close();
    conn = undefined;
  };
  const run = async (thread: string, input: string, signal: AbortSignal) => {
    if (signal.aborted) throw Error("Cancelled");
    clearTimeout(idle);
    const start = Date.now();
    if (conn && (conn.closed || !thread || conn.thread !== thread)) close();
    const c = conn ??= new Connection(options);
    const timeout = setTimeout(c.close, 45000);
    signal.addEventListener("abort", c.close, { once: true });
    try {
      if (!c.thread) await c.open(thread);
      const reply = await c.turn(input);
      reply.stats.ms = Date.now() - start;
      return { thread: c.thread, text: parse(reply.answer), stats: reply.stats };
    } catch (error) {
      c.close();
      throw error;
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener("abort", c.close);
      if (conn === c) idle = setTimeout(close, 120000);
    }
  };
  return { run, close };
}
