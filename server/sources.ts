import { createHash } from "node:crypto";
import { open, realpath, lstat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { lines, rules, type Preferences } from "../shared/settings.ts";

export const hash = (value: string) => createHash("sha256").update(value).digest("hex");
type Agent = { title?: string | null; labels?: Record<string, string> | null; cwd: string };
export type Documents = Record<string, string>;

function expand(value: string) {
  const file = value.startsWith("~") ? join(homedir(), value.slice(2)) : value;
  if (!isAbsolute(file) || (process.platform === "win32" && !/^[A-Z]:[\\/]/i.test(file)))
    throw Error("Expected a local path on this host");
  return resolve(file);
}

// Probe Git markers only. Do not run a shell or follow a worktree pointer.
export async function workspaceFiles(cwd: string, names: string[], inspect: (path: string) => Promise<Pick<import("node:fs").Stats, "isDirectory" | "isFile">> = lstat) {
  if (!names.length || !cwd || !isAbsolute(cwd)) return [];
  if (process.platform === "win32" && !/^[A-Za-z]:[\\/]/.test(cwd)) return [];
  const directories = [resolve(cwd)];
  while (true) {
    const dir = directories.at(-1)!;
    try {
      const marker = await inspect(join(dir, ".git"));
      if (marker.isDirectory() || marker.isFile()) {
        return directories.flatMap(folder => names.map(name => join(folder, ...name.split(/[\\/]/))));
      }
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") break;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    directories.push(parent);
  }
  return names.map(name => join(cwd, ...name.split(/[\\/]/)));
}

export async function selectDocuments(agent: Agent, settings: Preferences) {
  const plan = paths(agent, settings.documents);
  const files = await workspaceFiles(agent.cwd, lines(settings.workspace));
  if (files.length) plan.push({ name: basename(files[0]), files });
  return plan.concat(paths(agent, settings.advanced));
}

export function paths(agent: Agent, selection: string) {
  const plan: { name: string; files: string[] }[] = [];
  const under = (root: string) => {
    if (!agent.cwd || !isAbsolute(agent.cwd)) return false;
    const tail = relative(expand(root), agent.cwd);
    return !!tail && !isAbsolute(tail) && tail !== ".." && !tail.startsWith(".." + sep);
  };
  for (const rule of rules(selection)) {
    if (rule.when && !rule.when.some(c =>
      (c.title === undefined || c.title === agent.title) &&
      (c.exceptTitle === undefined || c.exceptTitle !== agent.title) &&
      (!c.under || c.under.some(under)) &&
      Object.entries(c.labels ?? {}).every(([key, expected]) => (agent.labels?.[key] || null) === expected)
    )) continue;
    const files: string[] = [];
    if ("path" in rule) files.push(expand(rule.path));
    else {
      const root = rule.roots.filter(under).map(expand).sort((a, b) => b.length - a.length)[0];
      if (!root) continue;
      for (let dir = resolve(agent.cwd); relative(root, dir); dir = dirname(dir)) {
        for (const name of rule.nearest) files.push(join(dir, name));
        if (dirname(dir) === dir) break;
      }
    }
    plan.push({ name: basename(files[0]), files });
  }
  return plan;
}

// Only the named local documents. Reject redirects and skip files with credential material.
const sensitive = /-----BEGIN .*PRIVATE KEY-----|\b(?:sk-[\w-]{18,}|gh[pousr]_[\w]{24,}|AIza[\w-]{30,}|Bearer\s+[\w.+/=-]{10,})|(?:password|api[_-]?key|access[_-]?token|비밀번호)\s*[:=]\s*\S+/i;
async function document(file: string) {
  try {
    const stat = await lstat(file);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 256 * 1024 || relative(await realpath(file), file)) return;
    const handle = await open(file, "r");
    try {
      const opened = await handle.stat();
      if (opened.dev !== stat.dev || opened.ino !== stat.ino || opened.size !== stat.size) return;
      const text = await handle.readFile("utf8");
      if (!text.includes("\0") && !sensitive.test(text)) return text;
    } finally { await handle.close(); }
  } catch { return; }
}
export async function readSources(plan: ReturnType<typeof paths>, read = document) {
  const documents: Documents = {};
  for (const { files } of plan) {
    for (const file of files) {
      const text = await read(file);
      if (!text) continue;
      const key = basename(file);
      let name = key;
      for (let n = 2; Object.hasOwn(documents, name); n++) name = key + " (" + n + ")";
      documents[name] = text;
      break;
    }
  }
  return documents;
}

type Edit = { at?: string; remove?: string[]; insert?: string[] };

function location(lines: string[], start: number) {
  const headings: string[] = [];
  let level = 7;
  for (let i = start - 1; i >= 0 && level > 1; i--) {
    const title = /^ {0,3}(#{1,6})\s+/.exec(lines[i]);
    if (title && title[1].length < level) {
      level = title[1].length;
      headings.unshift(lines[i].trim());
    }
  }
  return headings.join(" / ") || Array.from(lines[start - 1]).slice(0, 80).join("");
}

function shorten(line: string) {
  const chars = Array.from(line);
  return chars.length > 180 ? chars.slice(0, 120).join("") + "…" + chars.slice(-30).join("") : line;
}

function diff(previous: string | undefined, text: string) {
  if (typeof previous !== "string" || sensitive.test(previous)) return text;
  const a = previous.split("\n"), b = text.split("\n");
  // Keep the most unchanged text in order, favouring long lines over blank lines.
  const width = b.length + 1, cells = (a.length + 1) * width;
  if (cells > 1_000_000) return text;
  const keep = new Uint32Array(cells);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      const k = i * width + j;
      keep[k] = a[i] === b[j] ? a[i].length + 1 + keep[k + width + 1]
        : Math.max(keep[k + width], keep[k + 1]);
    }
  }
  const edits: Edit[] = [];
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    const start = i, next = j;
    while (a[i] !== b[j]) {
      const k = i * width + j;
      if (j === b.length || (i < a.length && keep[k + width] >= keep[k + 1])) i++;
      else j++;
    }
    const edit: Edit = {};
    if (start) edit.at = location(a, start);
    if (i > start) edit.remove = a.slice(start, i).map(shorten);
    if (j > next) edit.insert = b.slice(next, j);
    edits.push(edit);
  }
  return JSON.stringify(edits).length < JSON.stringify(text).length * 0.8 ? edits : text;
}

export function updates(before: Documents, current: Documents) {
  const changes: Record<string, string | Edit[] | null> = {};
  for (const [name, text] of Object.entries(current))
    if (text !== before[name]) changes[name] = diff(before[name], text);
  for (const name of Object.keys(before)) if (!current[name]) changes[name] = null;
  return changes;
}
