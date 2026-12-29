import { createHash } from "node:crypto";

export type Entry = {
  turnId?: string | null;
  seqStart: number;
  item: { type: string; text?: unknown; messageId?: unknown; clientMessageId?: unknown };
};
export type Scene = { key: string; turn: string; user: string[]; assistant: string };
const envelope = /<paseo-message\b|<agent-response>|^(?:Agent [\da-f-]{32,} |<environment_context>|# AGENTS\.md instructions)/iu;
const visible = (s: string) =>
  s
    .replace(/!\[[^\]]*\]\(data:[^)]+\)/gi, "[image]")
    .replace(
      /\b(?:sk-[\w-]{18,}|gh[pousr]_[a-zA-Z0-9]{24,}|AIza[\w-]{30,}|Bearer\s+[\w.+/=-]+)/gi,
      "[redacted]"
    )
    .replace(/((?:password|api[_-]?key|access_token|비밀번호)\s*[:=]\s*)[^\s,]+/gi, "$1[redacted]");
export function collect(entries: Entry[], includeReplies = false) {
  const rows = new Map<string, { user: string[]; last: string; id: string; unsafe: boolean }>();
  for (const e of entries) {
    const t = e.turnId,
      m = e.item;
    if (!t) continue;
    if (!rows.has(t)) rows.set(t, { user: [], last: "", id: "", unsafe: false });
    const r = rows.get(t)!;
    let s = typeof m.text === "string" ? m.text.trim() : "";
    if (m.type === "user_message") {
      if (/^(?:This is an automated|Base directory for this skill)/i.test(s)) continue;
      s = s.split(/<(?:system-reminder|hook|user-prompt-submit-hook|environment_context|local-command-|command-|user_instructions|permissions|subagent_notification|turn_aborted)/i, 1)[0]!.trim();
      if (!s) continue;
    }
    if (m.type === "user_message") {
      r.last = "";
      if (!m.clientMessageId || envelope.test(s)) {
        r.unsafe = true;
        continue;
      }
      r.user.push(visible(s));
    } else if (m.type === "assistant_message") {
      r.last = envelope.test(s) ? "" : visible(s);
      r.id = String(m.messageId || e.seqStart);
    } else if (m.type === "tool_call") r.last = "";
  }
  const out: Scene[] = [];
  for (const [turn, r] of rows) {
    if ((!includeReplies && (r.unsafe || !r.user.length)) || !r.last) continue;
    const key = createHash("sha256")
      .update(turn + "|" + r.id)
      .digest("hex");
    out.push({ key, turn, user: r.user, assistant: r.last });
  }
  return out;
}
