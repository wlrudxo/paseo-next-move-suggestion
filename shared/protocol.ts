import { schema } from "./settings.ts";
import { id } from "./identity.ts";
import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";

export const lastRun = z.object({
  result: z.enum(["suggested", "none", "error"]),
  at: z.number().int().nonnegative(),
  ms: z.number().nonnegative(),
});
export type LastRun = z.infer<typeof lastRun>;
const view = z.object({
  enabled: z.boolean(), text: z.string(), current: lastRun.shape.result.optional(),
  busy: z.boolean(), settingsError: z.string().optional(), last: lastRun.optional(),
});
export type ViewState = z.infer<typeof view>;
const identity = z.object({ agentId: z.string().min(1), viewer: z.string().min(1) });
export const watch = defineSubscription({ name: id + ".watch", input: identity, event: view });
export const action = defineRpc({
  name: id + ".action",
  input: identity.extend({ kind: z.enum(["on", "off", "typing", "empty", "dismiss"]) }),
  output: z.boolean(),
});

export const settings = defineRpc({
  name: id + ".settings",
  input: z.union([z.strictObject({}), z.strictObject({ base: schema, values: schema })]),
  output: z.union([z.object({ values: schema }), z.object({ error: z.string() })]),
});
