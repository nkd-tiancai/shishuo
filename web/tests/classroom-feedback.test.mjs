import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { sourceLoader } from "./source-loader.mjs";

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "socratopia-feedback-"));
  const messages = [{ role: "user", content: "为什么？" }, { role: "主讲教师", content: "实际课堂回答" }];
  const store = sourceLoader({ "./env": { PATHS: {}, pathOrThrow: () => root }, "./learning-records": {
    learningIdentity: (_kind, slug) => ({ slug }), readLearningRecord: async () => ({ messages }),
  } })("lib/classroom-feedback.ts");
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return { root, store, messages };
}

test("feedback binds an actual classroom statement, is idempotent, and never calls a model", async t => {
  const { store } = await fixture(t);
  const input = { conceptSlug: "alpha", messageIndex: 1, content: "实际课堂回答", kind: "factual" };
  const first = await store.saveFeedback(input);
  assert.equal(first.status, "pending");
  assert.equal((await store.saveFeedback(input)).id, first.id);
  assert.equal((await store.listFeedback("alpha")).length, 1);
  assert.equal((await store.listFeedback("beta")).length, 0);
  await assert.rejects(store.saveFeedback({ ...input, content: "伪造发言" }));
  await assert.rejects(store.saveFeedback({ ...input, messageIndex: 0, content: "为什么？" }));
  assert.match(await store.feedbackContext("alpha"), /只是待核对/);
  await store.resolveFeedback(first.id);
  assert.equal(await store.feedbackContext("alpha"), "");
});

test("corrupt feedback is not treated as an empty list or overwritten", async t => {
  const { root, store } = await fixture(t);
  const file = path.join(root, "classroom-feedback.json");
  await fs.writeFile(file, JSON.stringify([{ kind: "factual" }]));
  await assert.rejects(store.listFeedback());
  await assert.rejects(store.saveFeedback({ conceptSlug: "alpha", messageIndex: 1, content: "实际课堂回答", kind: "factual" }));
  assert.equal(await fs.readFile(file, "utf8"), '[{"kind":"factual"}]');
});
