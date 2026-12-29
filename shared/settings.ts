import { defaultPrompt } from "./prompt.ts";
import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

const local = z.string().regex(/^(?:~[\\/]|\/(?!\/)|[A-Za-z]:[\\/])[^\0\r\n]+$/)
  .refine(path => !path.slice(2).includes(":") && !path.split(/[\\/]/).includes(".."));
const note = /\.(?:md|markdown|txt|rst|org)$/i;
const relativeNote = z.string().regex(note).refine(path =>
  !path.startsWith("~") &&
  !/[:\0\r\n]/.test(path) && path.split(/[\\/]/).every(p => p && !/[. ]$/.test(p)));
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

export function lines(value: string) {
  return value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
}

export function rules(value: string) {
  return lines(value).map(line => rule.parse(line.startsWith("{") ? JSON.parse(line) : { path: line }));
}

export const efforts = ["low", "medium", "high", "xhigh"] as const;
export const schema = z.object({
  prompt: z.string().trim().min(1).max(16000).optional(),
  documents: z.string().max(16000).refine(value =>
    lines(value).every(line => local.regex(note).safeParse(line).success)).default(""),
  workspace: z.string().max(4000).refine(value => {
    const names = lines(value);
    return names.length <= 32 && names.every(name => relativeNote.safeParse(name).success);
  }).default(""),
  advanced: z.string().max(16000).refine(value => {
    try { rules(value); return true; } catch { return false; }
  }).default(""),
  turns: z.number().int().min(1).max(100).default(20),
  model: z.string().trim().max(128).regex(/^[a-zA-Z0-9._/-]*$/).default(""),
  effort: z.enum(efforts).default("high"),
}).refine(v => lines(v.documents).length + lines(v.advanced).length <= 32)
  .transform(({ prompt, ...rest }) => ({
    ...rest, ...(prompt && prompt !== defaultPrompt ? { prompt } : {}),
  }));

export type Preferences = z.output<typeof schema>;

export const preferences = defineSettings({
  id: "preferences", scope: "host", version: 2, schema,
  migrate(values, fromVersion) {
    if (fromVersion !== 1) return values;
    const { documents, extra, ...other } = z.object({
      documents: z.string().default(""), extra: z.string().default(""),
    }).passthrough().parse(values);
    const entries = lines(documents);
    return schema.parse({
      ...other,
      documents: entries.filter(s => !s.startsWith("{")).join("\n"),
      advanced: entries.filter(s => s.startsWith("{")).join("\n"),
      ...(extra.trim() ? { prompt: defaultPrompt + "\n\n" + extra.trim() } : {}),
    });
  },
});
