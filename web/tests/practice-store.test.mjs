import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { sourceLoader } from "./source-loader.mjs";

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "socratopia-practice-"));
  const env = { PATHS: {}, pathOrThrow: () => root };
  const calls = { generate: 0, grade: 0, prompts: [] };
  const load = sourceLoader({
    "./env": env,
    "./knowledge-index": { getConcept: slug => ({ slug, title: "课程", file: "source.md" }) },
    "./file-reader": { readTextbookChapter: async () => "加法的教材原文：1+1=2" },
    "./llm-router": { chat: async (_model, messages, options) => {
      assert.equal(options.purpose, "practice");
      if (messages[0].content.includes("生成练习")) { calls.generate++; calls.prompts.push(messages[0].content); return JSON.stringify({ questions: [{ prompt: "1+1=?", answer: "2", hint: "加一", explanation: "1加1等于2", concept: "加法" }] }); }
      calls.grade++; return JSON.stringify({ verdict: "correct", feedback: "计算正确", evidence: "1+1=2" });
    } },
  });
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return { store: load("lib/practice-store.ts"), calls, load };
}

test("practice is persisted and generated once with hidden answers until explicitly revealed", async t => {
  const f = await fixture(t), input = { conceptSlug: "alpha", requestId: "practice-request-001", count: 1 };
  const set = await f.store.createPractice(input);
  const again = await f.store.createPractice(input);
  assert.equal(set.id, again.id); assert.equal(f.calls.generate, 1);
  assert.equal(set.questions[0].answer, undefined);
  assert.equal(set.questions[0].solution, undefined);
  const shown = await f.store.changePractice(set.id, { action: "solution", questionId: set.questions[0].id, roundId: set.questions[0].round.id });
  assert.equal(shown.questions[0].solution, "2\n\n1加1等于2");
  assert.equal(shown.attempts.length, 0);
});

test("focused repractice uses the confirmed original misunderstanding and cannot silently change focus on retry", async t => {
  const f = await fixture(t), observations = f.load("lib/learning-observations.ts");
  const messages = [{ role: "user", content: "我以为一加一是三", timestamp: 1 }, { role: "主讲教师", content: "这里有个误区：普通加法中一加一是二。", timestamp: 2 }];
  const candidate = await observations.observeSavedTurn("alpha", "practice-focus-origin", { messages, lastTurn: messages });
  const input = { conceptSlug: "alpha", requestId: "focused-practice-001", count: 1, focusId: candidate.id };
  await assert.rejects(f.store.createPractice(input));
  await observations.changeObservation(candidate.id, "confirm");
  const set = await f.store.createPractice(input);
  assert.equal(set.focus.userQuote, "我以为一加一是三");
  assert.match(f.calls.prompts[0], /我以为一加一是三/);
  await observations.changeObservation(candidate.id, "resolve");
  assert.equal((await f.store.createPractice(input)).id, set.id);
  await assert.rejects(f.store.createPractice({ ...input, focusId: undefined }));
});

test("hint use is recorded; grading retries do not duplicate, reattempts preserve history, disputes remain pending", async t => {
  const f = await fixture(t), set = await f.store.createPractice({ conceptSlug: "alpha", requestId: "practice-request-002", count: 1 });
  const q = set.questions[0];
  await f.store.changePractice(set.id, { action: "hint", questionId: q.id, roundId: q.round.id });
  const input = { action: "answer", questionId: q.id, roundId: q.round.id, answer: "2" };
  const first = await f.store.changePractice(set.id, input);
  await f.store.changePractice(set.id, input);
  assert.equal(f.calls.grade, 1); assert.equal(first.attempts[0].usedHint, true);
  const retry = await f.store.changePractice(set.id, { action: "retry", questionId: q.id, roundId: q.round.id });
  const second = await f.store.changePractice(set.id, { ...input, roundId: retry.questions[0].round.id });
  assert.equal(second.attempts.length, 2); assert.equal(second.attempts[1].usedHint, false);
  const disputed = await f.store.changePractice(set.id, { action: "dispute", attemptId: second.attempts[1].id });
  assert.equal(disputed.attempts[1].disputed, true);
  assert.equal((await f.store.practiceQueue())[0].status, "pending");
});
