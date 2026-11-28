import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { sourceLoader } from "./source-loader.mjs";

for (const failure of ["index", "checkpoint"]) test(`import recovers from ${failure} write failure without duplicate material or model work`, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "socratopia-import-recovery-"));
  const PATHS = { webDataDir: root, knowledgeIndex: path.join(root, "index.json"), markdownDir: path.join(root, "markdown") };
  const env = { PATHS, pathOrThrow: key => PATHS[key] };
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.writeFile(PATHS.knowledgeIndex, JSON.stringify({ knowledgeBases: { base: { concepts: {}, order: [] } }, papers: [] }));
  const storage = sourceLoader({ "./env": env })("lib/server-storage.ts");
  let armed = true, generations = 0;
  const store = sourceLoader({ "./env": env, "./server-storage": {
    ...storage,
    atomicWriteJson: async (file, value) => { if (armed && failure === "index" && file === PATHS.knowledgeIndex) { armed = false; throw new Error("simulated index write failure"); } return storage.atomicWriteJson(file, value); },
    writeJsonFile: async (file, value) => { if (armed && failure === "checkpoint" && value.result) { armed = false; throw new Error("simulated checkpoint write failure"); } return storage.writeJsonFile(file, value); },
  } })("lib/import-store.ts");
  const preview = await store.stageImport("original.md", "base", "# 原课程\n实际正文");
  const extract = async () => { generations++; return { title: "原课程", concepts: ["考点"], professor: "主讲教师", difficulty: 1 }; };
  await assert.rejects(store.commitImport(preview.id, ["all"], extract));
  if (failure === "index") assert.deepEqual(await fs.readdir(PATHS.markdownDir), []);
  const result = await store.commitImport(preview.id, ["all"], extract);
  assert.equal(result.slug, "original");
  assert.equal(generations, 1);
  const index = JSON.parse(await fs.readFile(PATHS.knowledgeIndex, "utf8"));
  assert.equal(index.knowledgeBases.base.order.length, 1);
  assert.equal(index.papers.length, 1);
  assert.deepEqual(await fs.readdir(PATHS.markdownDir), ["original.md"]);
});

for (const fail of [false, true]) test(`desktop import stores neutral teacher metadata (extraction failure=${fail})`, async t => {
  const before = process.env.SOCRATOPIA_DESKTOP;
  process.env.SOCRATOPIA_DESKTOP = '1';
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'desktop-neutral-import-'));
  t.after(async () => { if (before === undefined) delete process.env.SOCRATOPIA_DESKTOP; else process.env.SOCRATOPIA_DESKTOP = before; await fs.rm(root, { recursive: true, force: true }); });
  const PATHS = { webDataDir: root, knowledgeIndex: path.join(root, 'index.json'), markdownDir: path.join(root, 'markdown') };
  await fs.writeFile(PATHS.knowledgeIndex, JSON.stringify({ knowledgeBases: { base: { concepts: {}, order: [] } }, papers: [] }));
  const store = sourceLoader({ './env': { PATHS, pathOrThrow: key => PATHS[key] } })('lib/import-store.ts');
  const preview = await store.stageImport('my-book.md', 'base', '# 我的教材\n加法');
  const result = await store.commitImport(preview.id, ['all'], async () => { if (fail) throw new Error('no API'); return { title: '我的教材', concepts: ['加法'], professor: '助教', difficulty: 1 }; });
  assert.equal(result.extracted.professor, '课堂自选');
  assert.doesNotMatch(await fs.readFile(PATHS.knowledgeIndex, 'utf8'), /助教|主讲教师|自用文档/);
});
