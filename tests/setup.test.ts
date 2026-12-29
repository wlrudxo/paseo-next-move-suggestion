import assert from "node:assert/strict";
import { test } from "node:test";
import type { AgentToolContext } from "@getpaseo/plugin/server";
import { setupTool } from "../server/setup.ts";
import { defaultPrompt, fixedInstructions } from "../shared/prompt.ts";
import { schema } from "../shared/settings.ts";

function fixture() {
  let values = schema.parse({ turns: 7, model: "sample" });
  let version = 0;
  const tool = setupTool({
    async read() { return { status: "ready", values, revision: String(version) }; },
    subscribe() { throw Error("Unexpected subscription"); },
  }, async request => {
    assert.equal(request.revision, String(version));
    values = request.values;
    version++;
  }, new Set(["main"]));
  const call = async (input = {}, id = "main") => tool.execute(tool.input.parse(input), { agent: { id } } as AgentToolContext);
  return { call, changed: () => version++, saves: () => version };
}

test("Setup reads instructions and saves only the requested fields", async () => {
  const { call, saves } = fixture();
  const read = (await call()).structuredContent as Record<string, unknown>;
  assert.equal(read.prompt, defaultPrompt);
  assert.equal(read.fixedInstructions, fixedInstructions);
  assert.equal(saves(), 0);
  const patch = { workspace: "STATUS.md", prompt: "Ask a question." };
  assert.deepEqual((await call(patch)).structuredContent, schema.parse({ turns: 7, model: "sample", ...patch }));
  assert.equal(saves(), 1);
});

test("No write on invalid input or a concurrent edit in the settings screen", async () => {
  const { call, saves, changed } = fixture();
  await assert.rejects(call({}, "guest"), /owner/);
  await call();
  await assert.rejects(call({ workspace: "../notes.md", turns: 10 }), /workspace/);
  await assert.rejects(call({ fixedInstructions: "edit" }));
  assert.equal(saves(), 0);
  changed();
  await assert.rejects(call({ turns: 3 }), /Read current settings/);
  assert.equal(saves(), 1);
});
