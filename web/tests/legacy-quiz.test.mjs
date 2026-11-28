import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { sourceLoader } from "./source-loader.mjs";

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "socratopia-oldquiz-"));
  const PATHS = { webDataDir: path.join(root, "data"), teacherDir: path.join(root, "teacher") };
  let calls = 0;
  const env = { PATHS, pathOrThrow: key => PATHS[key] };
  const load = sourceLoader({ "./env": env, "@/lib/env": env, "./knowledge-index": { getConcept: slug => slug === "alpha" ? { slug, title: "旧课程", file: "text.md" } : undefined, getAllConcepts: () => [{ slug: "alpha" }] }, "./file-reader": { readTextbookChapter: async () => "教材依据：加法。" }, "./llm-router": { chat: async () => { calls++; return "部分正确，需要再核对。"; } } });
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return { root, PATHS, store: load("lib/legacy-quiz.ts"), calls: () => calls };
}

test("legacy grading stores actual questions, unchanged answers, source and feedback; retries do not generate or append twice", async t => {
  const f = await fixture(t), input = { conceptSlug: "alpha", action: "grade", history: "原题：1+1=?", userAnswers: "# 我的原答案\n3", requestId: "old-quiz-request-1" };
  const result = await f.store.runLegacyQuiz(input);
  await f.store.runLegacyQuiz(input);
  assert.equal(f.calls(), 1);
  assert.match(result.feedback, /部分正确/);
  const records = await f.store.readLegacyQuizzes("alpha");
  assert.equal(records.records.length, 1);
  assert.match(records.records[0].content, /原题：1\+1=\?/);
  assert.match(records.records[0].content, /# 我的原答案\n3/);
  assert.match(records.records[0].content, /教材依据：加法/);
  await assert.rejects(f.store.runLegacyQuiz({ ...input, userAnswers: "changed" }));
  await assert.rejects(f.store.runLegacyQuiz({ ...input, history: "", requestId: "old-quiz-request-2" }));
});

test("historical markdown remains untouched and missing original questions are explicitly marked", async t => {
  const f = await fixture(t), dir = path.join(f.PATHS.teacherDir, "quiz"); await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, "2026-06-16-alpha.md"), content = "# 旧自测\n## 题目&解答\n我的旧答案\n## 批改结果\n旧批改";
  await fs.writeFile(file, content);
  const result = await f.store.readLegacyQuizzes("alpha");
  assert.equal(result.records[0].content, content);
  assert.match(result.records[0].warning, /未保存独立的原题/);
  assert.equal(await fs.readFile(file, "utf8"), content);
});
