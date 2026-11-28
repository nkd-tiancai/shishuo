import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { sourceLoader } from "./source-loader.mjs";

test("corrupt knowledge index is an error in both API and lookup, never an empty library", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "socratopia-readfail-")), file = path.join(root, "index.json");
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.writeFile(file, "{broken");
  const env = { PATHS: { knowledgeIndex: file }, pathOrThrow: () => root };
  const load = sourceLoader({ "./env": env, "@/lib/env": env });
  assert.throws(() => load("lib/knowledge-index.ts").getConcept("alpha"));
  assert.equal((await load("app/api/library/route.ts").GET()).status, 500);
  assert.equal(await fs.readFile(file, "utf8"), "{broken");
});

test("material read failures propagate, while genuinely missing files remain distinguishable", async () => {
  const denied = Object.assign(new Error("denied"), { code: "EACCES" });
  const env = { PATHS: {}, pathOrThrow: () => "D:/fixture" };
  const broken = sourceLoader({ "./env": env, "fs/promises": { readFile: async () => { throw denied; } } })("lib/file-reader.ts");
  await assert.rejects(broken.readMarkdownFile("markdown/a.md"), /denied/);
  const missing = sourceLoader({ "./env": env, "fs/promises": { readFile: async () => { throw Object.assign(new Error("missing"), { code: "ENOENT" }); } } })("lib/file-reader.ts");
  assert.equal(await missing.readMarkdownFile("markdown/a.md"), "");
});
