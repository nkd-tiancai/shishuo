import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { sourceLoader } from "./source-loader.mjs";

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "socratopia-export-"));
  const vault = path.join(root, "vault"), data = path.join(root, "data");
  await fs.mkdir(vault); await fs.writeFile(path.join(vault, "既有笔记.md"), "独立学习原文");
  const load = sourceLoader({ "./env": { PATHS: {}, pathOrThrow: () => data }, "./obsidian-paths": { DEFAULT_VAULT: vault, OUTPUT_RELATIVE: "2.Areas/personal-growth/_wiki/Socratopia" } });
  await load("lib/obsidian-store.ts").configureVault({ enabled: true, grants: [] });
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return { root, vault, data, store: load("lib/obsidian-export.ts") };
}
const doc = { kind: "classroom", id: "completion-one", conceptSlug: "alpha", title: "真实课堂", content: "# 真实课堂\n原话与纠正。" };

test("exports only in output area and repeated exports reuse the same file without changing independent notes", async t => {
  const f = await fixture(t), first = await f.store.publishGenerated(doc);
  assert.equal(first.state, "written");
  assert.ok(first.relative.startsWith("2.Areas/personal-growth/_wiki/Socratopia/"));
  const second = await f.store.publishGenerated(doc);
  assert.equal(second.state, "unchanged"); assert.equal(first.relative, second.relative);
  assert.equal(await fs.readFile(path.join(f.vault, "既有笔记.md"), "utf8"), "独立学习原文");
  assert.equal((await fs.readdir(path.dirname(path.join(f.vault, first.relative)))).length, 1);
});

test("manual edits stop export; comparison acknowledgement creates a new version and never overwrites", async t => {
  const f = await fixture(t), first = await f.store.publishGenerated(doc);
  const file = path.join(f.vault, first.relative);
  await fs.writeFile(file, "我亲自补充的理解");
  const conflict = await f.store.publishGenerated(doc);
  assert.equal(conflict.state, "conflict"); assert.equal(conflict.current, "我亲自补充的理解");
  assert.equal(await fs.readFile(file, "utf8"), "我亲自补充的理解");
  const generated = await f.store.publishGenerated(doc, conflict.approval);
  assert.equal(generated.state, "written"); assert.notEqual(generated.relative, first.relative);
  assert.equal(await fs.readFile(file, "utf8"), "我亲自补充的理解");
  assert.equal((await f.store.publishGenerated(doc)).relative, generated.relative);
});

test("changed generated content creates a version, while stale manual-conflict acknowledgement is rejected", async t => {
  const f = await fixture(t), first = await f.store.publishGenerated(doc);
  const second = await f.store.publishGenerated({ ...doc, content: "# 新整理\n仍基于真实回答。" });
  assert.notEqual(first.relative, second.relative);
  assert.equal(await fs.readFile(path.join(f.vault, first.relative), "utf8"), doc.content);
  await fs.writeFile(path.join(f.vault, second.relative), "手改一");
  const conflict = await f.store.publishGenerated(doc);
  await fs.writeFile(path.join(f.vault, second.relative), "手改二");
  assert.equal((await f.store.publishGenerated(doc, conflict.approval)).state, "conflict");
});

test("output directory junction cannot write outside the vault", async t => {
  const f = await fixture(t), outside = path.join(f.root, "outside");
  await fs.mkdir(outside); await fs.symlink(outside, path.join(f.vault, "2.Areas"), "junction");
  await assert.rejects(f.store.publishGenerated(doc));
  assert.deepEqual(await fs.readdir(outside), []);
});
