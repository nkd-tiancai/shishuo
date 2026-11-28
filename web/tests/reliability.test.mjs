import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { sourceLoader } from "./source-loader.mjs";

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "socratopia-reliability-"));
  const PATHS = { webDataDir: root, knowledgeIndex: path.join(root, "index.json"), progressIndex: path.join(root, "progress.json"), markdownDir: path.join(root, "markdown"), teacherDir: path.join(root, "teacher"), tutoringRoot: root };
  await fs.mkdir(PATHS.markdownDir); await fs.mkdir(PATHS.teacherDir);
  await fs.writeFile(PATHS.knowledgeIndex, JSON.stringify({ knowledgeBases: { base: { concepts: {}, order: [] } }, papers: [] }));
  const env = { PATHS, pathOrThrow: key => PATHS[key] };
  const load = sourceLoader({ "./env": env, "@/lib/env": env, "@/lib/llm-router": { chat: async () => '{"title":"测试课程","concepts":["测试"],"professor":"九雀","difficulty":2}' } });
  t.after(async () => { assert.ok(path.basename(root).startsWith("socratopia-reliability-")); await fs.rm(root, { recursive: true, force: true }); });
  return { root, PATHS, load };
}

test("corrupt JSON is not replaced by empty progress", async t => {
  const f = await fixture(t);
  await fs.writeFile(f.PATHS.progressIndex, "{broken");
  await assert.rejects(f.load("lib/progress-store.ts").markConceptLearned("alpha"));
  assert.equal(await fs.readFile(f.PATHS.progressIndex, "utf8"), "{broken");
});

test("concurrent progress updates preserve every course", async t => {
  const f = await fixture(t);
  const store = f.load("lib/progress-store.ts");
  await Promise.all(Array.from({ length: 20 }, (_, i) => store.markConceptLearned(`course-${i}`)));
  assert.equal((await store.getProgress()).learned.length, 20);
});

test("cross-site and non-local API requests are rejected", () => {
  const { allowedLocalRequest: allow } = sourceLoader()("lib/local-request.ts");
  assert.equal(allow("http://127.0.0.1:3000/api/providers", "https://evil.example", "cross-site"), false);
  assert.equal(allow("http://evil.example:3000/api/providers", null, null), false);
  assert.equal(allow("http://127.0.0.1:3000/api/providers", "http://127.0.0.1:3000", "same-origin"), true);
  assert.equal(allow("http://localhost:3000/api/providers", "http://127.0.0.1:3000", "same-origin"), true);
  assert.equal(allow("http://127.0.0.1:3000/api/providers", "http://localhost:3001", "same-origin"), false);
  assert.equal(allow("http://127.0.0.1:3000/api/health", null, null), true);
});

function upload(name, kbName = "base") {
  const body = new FormData(); body.set("file", new File(["# 本课\n正文"], name)); body.set("kbName", kbName);
  return new Request("http://localhost/api/library/upload", { method: "POST", body });
}

test("upload preserves existing source and rejects missing library before writing", async t => {
  const f = await fixture(t), api = f.load("app/api/library/upload/route.ts");
  await fs.writeFile(path.join(f.PATHS.markdownDir, "old.md"), "原资料");
  const preview = await (await api.POST(upload("old.md"))).json();
  assert.equal((await api.POST(confirm(preview.id))).status, 409);
  assert.equal(await fs.readFile(path.join(f.PATHS.markdownDir, "old.md"), "utf8"), "原资料");
  assert.equal((await api.POST(upload("new.md", "missing"))).status, 400);
  assert.deepEqual(await fs.readdir(f.PATHS.markdownDir), ["old.md"]);
});

test("concurrent uploads retain both entries and bind paper source explicitly", async t => {
  const f = await fixture(t), api = f.load("app/api/library/upload/route.ts");
  const results = await Promise.all([api.POST(upload("one.md")), api.POST(upload("two.md"))]);
  assert.ok(results.every(r => r.status === 200));
  assert.equal(Object.keys(JSON.parse(await fs.readFile(f.PATHS.knowledgeIndex, "utf8")).knowledgeBases.base.concepts).length, 0);
  assert.deepEqual(await fs.readdir(f.PATHS.markdownDir), []);
  const previews = await Promise.all(results.map(r => r.json()));
  assert.ok(previews.every(p => p.content.includes("正文") && p.id));
  const committed = await Promise.all(previews.map(p => api.POST(confirm(p.id))));
  assert.ok(committed.every(r => r.status === 200));
  assert.equal((await api.POST(confirm(previews[0].id))).status, 200);
  const index = JSON.parse(await fs.readFile(f.PATHS.knowledgeIndex, "utf8"));
  assert.equal(Object.keys(index.knowledgeBases.base.concepts).length, 2);
  assert.deepEqual(index.papers.map(p => p.sourceFile).sort(), ["one.md", "two.md"]);
});

function confirm(id, sections = ["all"]) {
  return new Request("http://localhost/api/library/upload", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, sections }) });
}

test("import previews exact selected sections and rejects an unconfirmed or changed selection", async t => {
  const f = await fixture(t), api = f.load("app/api/library/upload/route.ts");
  const body = new FormData(); body.set("file", new File(["# 甲\n甲正文\n# 乙\n乙正文"], "chapters.md")); body.set("kbName", "base");
  const preview = await (await api.POST(new Request("http://localhost/api/library/upload", { method: "POST", body }))).json();
  assert.equal(preview.sections.length, 2);
  assert.equal((await api.POST(confirm(preview.id, ["unknown"]))).status, 400);
  const selected = [preview.sections[1].id];
  assert.equal((await api.POST(confirm(preview.id, selected))).status, 200);
  assert.equal(await fs.readFile(path.join(f.PATHS.markdownDir, "chapters.md"), "utf8"), "# 乙\n乙正文");
  assert.equal((await api.POST(confirm(preview.id))).status, 409);
});

test("new library rejects prototype keys and retains concurrent libraries", async t => {
  const f = await fixture(t), api = f.load("app/api/library/new-kb/route.ts");
  const req = key => new Request("http://localhost/api/library/new-kb", { method: "POST", body: JSON.stringify({ key, label: key }) });
  assert.equal((await api.POST(req("__proto__"))).status, 400);
  await Promise.all([api.POST(req("one")), api.POST(req("two"))]);
  assert.equal(Object.keys(JSON.parse(await fs.readFile(f.PATHS.knowledgeIndex, "utf8")).knowledgeBases).length, 3);
});
