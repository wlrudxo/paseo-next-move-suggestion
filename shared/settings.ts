import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

const local = z.string().regex(/^(?:~[\\/]|\/(?!\/)|[A-Za-z]:[\\/])[^\0\r\n]+$/)
  .refine(path => !path.slice(2).includes(":") && !path.split(/[\\/]/).includes(".."));
const note = /\.(?:md|markdown|txt|rst|org)$/i;
const relativeNote = z.string().regex(note).refine(path =>
  !/[:\0\r\n]/.test(path) && path.split(/[\\/]/).every(p => p && p !== "." && p !== ".."));
const condition = z.strictObject({
  labels: z.record(z.string(), z.string().nullable()).optional(),
  title: z.string().optional(),
  exceptTitle: z.string().optional(),
  under: z.array(local).min(1).optional(),
});
const when = z.array(condition).min(1).optional();
const rule = z.union([
  z.strictObject({ path: local.regex(note), when }),
  z.strictObject({ nearest: z.array(relativeNote).min(1).max(8), roots: z.array(local).min(1), when }),
]);

// A plain path is enough for a global note. Advanced rules occupy one JSON line each.
export function rules(value: string) {
  return value.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line =>
    rule.parse(line.startsWith("{") ? JSON.parse(line) : { path: line }));
}

export const efforts = ["low", "medium", "high", "xhigh"] as const;
export const schema = z.object({
  documents: z.string().max(16000).refine(value => {
    try { return rules(value).length <= 32; } catch { return false; }
  }).default(""),
  turns: z.number().int().min(1).max(100).default(20),
  model: z.string().trim().max(128).regex(/^[a-zA-Z0-9._/-]*$/).default(""),
  effort: z.enum(efforts).default("high"),
  extra: z.string().trim().max(4000).default(""),
});
export type Preferences = z.output<typeof schema>;
export const preferences = defineSettings({ id: "preferences", scope: "host", version: 1, schema });
