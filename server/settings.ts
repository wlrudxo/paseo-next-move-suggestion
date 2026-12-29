import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { schema, type Preferences } from "../shared/settings.ts";

export class SettingsError extends Error {}

const defaults = schema.parse({});
function validate(value: unknown) {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const fields = result.error.issues.map(issue => issue.code === "unrecognized_keys"
    ? issue.keys.join(", ") : issue.path[0] ?? (issue.code === "custom" ? "documents + advanced ≤ 32" : "JSON object"));
  const hints: Record<string, string> = {
    turns: "1–100", prompt: "1–16000", effort: "low / medium / high / xhigh",
    workspace: "STATUS.md", documents: "~/notes.md", advanced: "JSONL", model: "a-z A-Z 0-9 . _ / -",
  };
  throw new SettingsError("settings.json · " + fields.map(String).map(field =>
    Object.hasOwn(hints, field) ? field + " (" + hints[field] + ")" : field).join(", "));
}

export function settingsFile(directory: string) {
  const path = join(directory, "settings.json");
  function read() {
    let raw: string;
    try { raw = readFileSync(path, "utf8"); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return defaults;
      throw new SettingsError("settings.json · I/O");
    }
    let value: unknown;
    try { value = JSON.parse(raw.replace(/^\uFEFF/, "")); }
    catch { throw new SettingsError("settings.json · JSON syntax"); }
    return validate(value);
  }

  // Merge only fields edited in the form. Never replace an invalid or conflicting file.
  function save(base: Preferences, values: Preferences) {
    const next = { ...read() };
    for (const key of Object.keys({ ...base, ...values }) as (keyof Preferences)[]) {
      if (base[key] === values[key]) continue;
      if (next[key] !== base[key] && next[key] !== values[key]) throw new SettingsError("settings.json · " + key);
      Object.assign(next, { [key]: values[key] });
    }
    const merged = validate(next);
    const changes = Object.fromEntries(Object.entries(merged).filter(([key, value]) =>
      value !== defaults[key as keyof Preferences]));
    const tmp = path + "." + process.pid + ".tmp";
    writeFileSync(tmp, JSON.stringify(changes, null, 2) + "\n", { mode: 0o600 });
    renameSync(tmp, path);
    return merged;
  }
  return { read, save };
}
