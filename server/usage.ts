import { appendFileSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";
import { home } from "./model.ts";
import { hash } from "./sources.ts";

export type Usage = {
  start: number; mode: "first" | "resume" | "version" | "tokens" | "calls" | "cursor" | "unfinished";
  end: "completed" | "error" | "off" | "archive" | "stop" | "idle";
  ms: number; typed: boolean; away: boolean; superseded: boolean; dismissed: boolean;
  input?: number; cached?: number; output?: number; reasoning?: number;
};

// Keep counts, never text, file paths, raw IDs or error messages.
export function usage(id: string, data: Usage) {
  try {
    const path = join(home, "usage.jsonl");
    if ((statSync(path, { throwIfNoEntry: false })?.size ?? 0) >= 512 * 1024)
      renameSync(path, path + ".1");
    appendFileSync(path, JSON.stringify({ room: hash(id).slice(0, 16), ...data }) + "\n");
  } catch { /* Optional diagnostics must never affect the suggestion. */ }
}
