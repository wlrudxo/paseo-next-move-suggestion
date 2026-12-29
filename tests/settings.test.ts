import { settingsFile } from "../server/settings.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { mkdtemp, writeFile, link, mkdir } from "node:fs/promises";
import { paths, readSources, updates, selectDocuments, workspaceFiles } from "../server/sources.ts";
import { findCodex } from "../server/executable.ts";
import { schema } from "../shared/settings.ts";
import { defaultPrompt, fixedInstructions, instructions } from "../shared/prompt.ts";
import { name, id } from "../shared/identity.ts";
import { readFileSync } from "node:fs";

test("Package, manifest and runtime use one identity", () => {
  const manifest = JSON.parse(readFileSync("paseo-plugin.json", "utf8"));
  assert.equal(manifest.id, id);
  assert.equal(manifest.name, name);
  assert.equal(JSON.parse(readFileSync("package.json", "utf8")).name, "paseo-" + id);
});

test("Default settings read no documents and reject invalid options", async () => {
  const defaults = schema.parse({});
  assert.equal(defaults.turns, 20);
  assert.equal(defaults.model, "");
  assert.deepEqual(await readSources(paths({ cwd: process.cwd() }, defaults.documents), async () => {
    throw Error("unexpected read");
  }), {});
  for (const option of [{ turns: 0 }, { turns: 1.2 }, { turns: 101 }, { effort: "other" },
    { model: 'foo" --flag' }, { prompt: "x".repeat(16001) }, { prompt: "  " }]) assert.equal(schema.safeParse(option).success, false);
  for (const documents of ["notes.md", "~/.env", "//remote/notes.md", "~/../notes.md", "{",
    '{"nearest":["../outside.md"],"roots":["~/projects"]}', '{"path":"~/a.md","if":{}}'])
    assert.equal(schema.safeParse({ documents }).success, false);
});

test("Select named files by labels or title, search only below explicit roots and track deletions", async () => {
  const root = join(homedir(), "projects");
  const cwd = join(root, "blue", "src");
  const selection = ["~/notes.md",
    JSON.stringify({ path: "~/plan.md", when: [{ labels: { kind: "design" } }, { title: "Design", labels: { kind: null } }] }),
    JSON.stringify({ nearest: ["scope.md", "docs/scope.md"], roots: [root], when: [
      { labels: { kind: "build" } }, { labels: { kind: null }, exceptTitle: "Design", under: [root] },
    ] }),
  ].join("\n");
  const read = async (file: string) => file.endsWith("scope.md") && file !== join(root, "blue", "docs", "scope.md") ? undefined : "v1";
  const design = await readSources(paths({ cwd, title: "Design" }, selection), read);
  assert.deepEqual(design, { "notes.md": "v1", "plan.md": "v1" });
  assert.deepEqual(await readSources(paths({ cwd, labels: { kind: "design" } }, selection), read), design);
  const build = await readSources(paths({ cwd }, selection), read);
  assert.deepEqual(updates(design, build), { "scope.md": "v1", "plan.md": null });
  assert.deepEqual(updates(build, design), { "scope.md": null, "plan.md": "v1" });
  for (const dir of [root, root + "-other"]) assert.equal(paths({ cwd: dir, labels: { kind: "build" } }, selection).length, 1);
  const duplicates = paths({ cwd }, "~/notes.md\n~/example/notes.md");
  assert.deepEqual(Object.keys(await readSources(duplicates, read)), ["notes.md", "notes.md (2)"]);
});

test("Read only regular, single-link notes without recognized secrets", async () => {
  await mkdir(".local", { recursive: true });
  const cwd = await mkdtemp(resolve(".local", "notes-"));
  const files = ["plain", "duplicate", "alias", "filtered", "binary", "large"].map(n => join(cwd, n + ".md"));
  await writeFile(files[0], "local text");
  await writeFile(files[1], "linked");
  await link(files[1], files[2]);
  await writeFile(files[3], ["password", "example"].join("="));
  await writeFile(files[4], "\0");
  await writeFile(files[5], "a".repeat(262145));
  assert.deepEqual(await readSources(paths({ cwd }, files.join("\n"))), { "plain.md": "local text" });
});

test("Resolve native Windows binaries, including npm layouts, without a shell", () => {
  const host = { platform: "win32", arch: "x64", home: "X:/home", path: ".;X:/bin", appData: "X:/data" };
  const direct = "X:\\bin\\codex.exe";
  assert.equal(findCodex(host, f => f === direct), direct);
  for (const arch of ["x64", "arm64"]) {
    const file = findCodex({ ...host, arch }, f => f.startsWith("X:\\data\\npm\\") && f.endsWith("\\bin\\codex.exe"));
    assert.ok(file.includes("codex-win32-" + arch));
    assert.ok(file.includes(arch === "x64" ? "x86_64" : "aarch64"));
  }
  assert.throws(() => findCodex(host, f => f.endsWith(".cmd")));
});

test("Use absolute PATH entries first on Linux and macOS with Homebrew fallback", () => {
  for (const platform of ["linux", "darwin"]) {
    const host = { platform, arch: "arm64", home: "/home/example", path: ".::relative:/custom/bin" };
    assert.equal(findCodex(host, () => true), "/custom/bin/codex");
    assert.equal(findCodex(host, f => f === "/opt/homebrew/bin/codex"), "/opt/homebrew/bin/codex");
    assert.throws(() => findCodex(host, () => false));
  }
});

test("Save edits only and show the complete prompt", () => {
  const custom = "Review the remaining constraint. ".repeat(160).trim();
  assert.ok(!("prompt" in schema.parse({ prompt: defaultPrompt, turns: 8 })));
  assert.equal(instructions(schema.parse({}).prompt), defaultPrompt + "\n\n" + fixedInstructions);
  assert.equal(instructions(schema.parse({ prompt: custom }).prompt), custom + "\n\n" + fixedInstructions);
  assert.equal(schema.parse({ prompt: custom }).prompt, custom);
});

test("Search the folder before parents, use a single match, and stop at a nested Git marker", async () => {
  await mkdir(".local", { recursive: true });
  const base = await mkdtemp(resolve(".local", "tree-"));
  const root = join(base, "project");
  const cwd = join(root, "src");
  await mkdir(join(cwd, "docs"), { recursive: true });
  await writeFile(join(root, ".git"), "gitdir: ignored");
  const files = ["brief.md", "docs/brief.md"];
  const prefs = schema.parse({ workspace: files.join("\n") });
  const plan = await selectDocuments({ cwd }, prefs);
  assert.deepEqual(plan[0].files, [cwd, root].flatMap(dir => files.map(f => join(dir, f))));
  await writeFile(join(base, "brief.md"), "out of scope");
  assert.deepEqual(await readSources(plan), {});
  await writeFile(join(root, "brief.md"), "root");
  assert.deepEqual(await readSources(plan), { "brief.md": "root" });
  await writeFile(join(cwd, "docs/brief.md"), "closer");
  assert.deepEqual(await readSources(plan), { "brief.md": "closer" });
  await writeFile(join(cwd, "brief.md"), "first");
  assert.deepEqual(await readSources(plan), { "brief.md": "first" });
  const missing = () => Promise.reject(Object.assign(new Error(), { code: "ENOENT" }));
  assert.deepEqual(await workspaceFiles(cwd, files, missing), files.map(f => join(cwd, f)));
  for (const workspace of ["../private.md", "docs\\..\\private.md", "/notes.md", "~/notes.md", "docs//notes.md", "a:note.md", "file.exe"])
    assert.equal(schema.safeParse({ workspace }).success, false);
  assert.equal(schema.safeParse({ advanced: '{"path":"~/a.md","if":{}}' }).success, false);
});

async function testFile() {
  await mkdir(".local", { recursive: true });
  const dir = await mkdtemp(resolve(".local", "prefs-"));
  return { ...settingsFile(dir), path: join(dir, "settings.json") };
}

test("Read sparse settings on demand and merge independent edits without overwriting conflicts", async () => {
  const file = await testFile();
  const initial = file.read();
  assert.deepEqual(initial, schema.parse({}));
  await writeFile(file.path, '\uFEFF{"workspace":"STATUS.md","prompt":"Short."}');
  const after = file.save(initial, { ...initial, turns: 3 });
  assert.deepEqual(after, schema.parse({ workspace: "STATUS.md", prompt: "Short.", turns: 3 }));
  assert.throws(() => file.save(initial, { ...initial, turns: 4 }), /turns/);
  assert.deepEqual(file.read(), after);
  file.save(after, schema.parse({ turns: 3 }));
  assert.deepEqual(JSON.parse(readFileSync(file.path, "utf8")), { turns: 3 });
});

test("Never overwrite malformed settings or expose the prompt in errors", async () => {
  const file = await testFile();
  const base = file.read();
  for (const [raw, field] of [
    ['{"prompt":"private"', /JSON syntax/],
    ['{"turns":101,"prompt":"private"}', /turns/],
    ['{"typo":true}', /typo/],
    ['{"workspace":"../private.md"}', /workspace/],
  ] as const) {
    await writeFile(file.path, raw);
    assert.throws(file.read, (e: Error) => field.test(e.message) && !e.message.includes("private"));
    assert.throws(() => file.save(base, base), field);
    assert.equal(readFileSync(file.path, "utf8"), raw);
  }
});
