import { homedir } from "node:os";
import { join } from "node:path";
import { createSession } from "./codex.ts";
import { id } from "../shared/identity.ts";
import type { Preferences } from "../shared/settings.ts";
import { instructions } from "../shared/prompt.ts";

export const home = join(process.env.PASEO_HOME || join(homedir(), ".paseo"), "plugin-data", id);

export function parse(raw: string): string {
  const value = JSON.parse(raw);
  const line = value?.suggestion;
  if ((line !== null && typeof line !== "string") || Object.keys(value).length !== 1)
    throw new Error("Invalid draft");
  if (line === null || /^(?:yes|ok(?:ay)?|sure|go ahead|continue|ㄱ+|응|그래|좋아|해줘|계속|진행해|고쳐)[.!? ]*$/iu.test(line.trim())) return "";
  return line.trim();
}

export function session({ model, effort, prompt }: Preferences, directory = home) {
  return createSession({
    name: "paseo_" + id.replaceAll("-", "_"), home: directory,
    model, effort, instructions: instructions(prompt), parse,
  });
}
