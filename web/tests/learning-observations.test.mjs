import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { sourceLoader } from "./source-loader.mjs";
async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "socratopia-observations-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return sourceLoader({ "./env": { PATHS: {}, pathOrThrow: () => root }, "./knowledge-index": { getConcept: slug => ({ slug, title: "独立性", professor: "主讲教师", concepts: ["独立性"] }) } })("lib/learning-observations.ts");
}
const messages = [{ role: "主讲教师", content: "所有事件都独立吗？", timestamp: 1 }, { role: "user", content: "我认为所有事件都独立", timestamp: 2 }, { role: "主讲教师", content: "这里有个误区：独立性需要验证。", timestamp: 3 }];

test("automatic correction signals remain pending until confirmed and preserve original evidence", async t => {
  const store = await fixture(t), saved = { messages, lastTurn: messages.slice(1) };
  const item = await store.observeSavedTurn("alpha", "observation-request-one", saved);
  assert.equal(item.misconceptionStatus, "pending");
  assert.equal(item.userQuote, messages[1].content);
  assert.equal(item.previousPrompt, messages[0].content);
  await assert.rejects(store.practiceFocus(item.id, "alpha"));
  await store.changeObservation(item.id, "confirm");
  assert.equal((await store.practiceFocus(item.id, "alpha")).id, item.id);
  await assert.rejects(store.practiceFocus(item.id, "beta"));
  await store.changeObservation(item.id, "resolve");
  await store.observeSavedTurn("alpha", "observation-request-one", saved);
  assert.equal((await store.listObservations("alpha"))[0].misconceptionStatus, "resolved");
});

test("optional practice is offered only without an unanswered question, and skipping stays skipped", async t => {
  const store = await fixture(t), user = { role: "user", content: "明白了", timestamp: 1 };
  const reply = { role: "主讲教师", content: "这个知识点的解释到这里。可以做一道随堂练习，也可以继续。", timestamp: 2 };
  const item = await store.observeSavedTurn("alpha", "practice-offer-one", { messages: [user, reply], lastTurn: [user, reply] });
  assert.equal(item.practiceReady, true);
  await store.changeObservation(item.id, "skip-practice");
  assert.equal((await store.listObservations("alpha"))[0].practiceSkipped, true);
  const question = { ...reply, content: reply.content + "你觉得条件是什么？" };
  assert.equal(await store.observeSavedTurn("alpha", "practice-offer-two", { messages: [user, question], lastTurn: [user, question] }), null);
});
