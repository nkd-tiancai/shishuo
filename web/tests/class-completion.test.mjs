import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { sourceLoader } from "./source-loader.mjs";

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "socratopia-completion-"));
  const PATHS = { webDataDir: path.join(root, "data"), teacherDir: path.join(root, "teacher") };
  const env = { PATHS, pathOrThrow: k => PATHS[k] };
  let badCards = true, calls = { diary: 0, flashcards: 0, progress: 0 }, text = "最新学习回答";
  const load = sourceLoader({
    "./env": env,
    "./knowledge-index": { getConcept: slug => slug === "alpha" ? { slug, title: "测试课", file: "text.md", professor: "助教" } : null },
    "./learning-records": { learningIdentity: () => ({}), readLearningRecord: async () => ({ messages: [{ role: "user", content: text, timestamp: 1 }], file: "teacher/课堂记录/测试课.md" }) },
    "./file-reader": { readTextbookChapter: async () => "教材依据" },
    "./progress-store": { markConceptLearned: async () => { calls.progress++; return { streak: 1, learned: ["alpha"] }; } },
    "./llm-router": { chat: async (_type, messages) => {
      if (messages[0].content.includes("JSON数组")) { calls.flashcards++; return badCards ? "not-json" : '[{"question":"问题","answer":"答案","concept":"独立性"}]'; }
      calls.diary++; return "[对话整理] 用户讨论了一个问题；尚未完成练习。";
    } },
  });
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return { PATHS, calls, store: load("lib/class-completion.ts"), cardsOK: () => { badCards = false; }, nextSession: () => { text = "下一次学习回答"; } };
}

test("partial completion retries only failed cards, preserves diary and progress, and remains idempotent", async t => {
  const f = await fixture(t);
  const first = await f.store.completeClass({ conceptSlug: "alpha" });
  assert.equal(first.steps.flashcards.status, "failed");
  assert.equal(first.steps.diary.status, "done");
  assert.equal(first.steps.progress.status, "done");
  f.cardsOK();
  const second = await f.store.completeClass({ conceptSlug: "alpha", completionId: first.completionId });
  assert.equal(second.steps.flashcards.status, "done");
  assert.equal(second.flashcards[0].concept, "独立性");
  assert.deepEqual(f.calls, { diary: 1, flashcards: 2, progress: 1 });
  await f.store.completeClass({ conceptSlug: "alpha", completionId: first.completionId });
  assert.deepEqual(f.calls, { diary: 1, flashcards: 2, progress: 1 });
  const diary = await fs.readFile(path.join(f.PATHS.teacherDir, "diary.md"), "utf8");
  assert.equal(diary.split("用户讨论了").length - 1, 1);
});

test("different completions on the same day keep separate card files and reject missing course", async t => {
  const f = await fixture(t); f.cardsOK();
  const first = await f.store.completeClass({ conceptSlug: "alpha" });
  f.nextSession();
  const second = await f.store.completeClass({ conceptSlug: "alpha" });
  assert.notEqual(first.completionId, second.completionId);
  assert.equal((await fs.readdir(path.join(f.PATHS.teacherDir, "flashcards"))).length, 2);
  await assert.rejects(f.store.completeClass({ conceptSlug: "missing" }));
});
