import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { sourceLoader } from "./source-loader.mjs";

async function fixture(t, extra = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "socratopia-conversation-"));
  const PATHS = { teacherDir: path.join(root, "teacher"), webDataDir: path.join(root, "data") };
  await fs.mkdir(PATHS.teacherDir);
  const env = { PATHS, pathOrThrow: key => PATHS[key] };
  const load = sourceLoader({ "./env": env, "@/lib/env": env, ...extra });
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return { PATHS, load };
}
const scene = { mode: "private", targetCharacter: "同学乙", chatMode: "normal" };
const request = { ...scene, requestId: "test-conversation-001", message: "你好" };

test("group output retains repeated speakers and multiline math without merging private speakers", async t => {
  const f = await fixture(t);
  const { conversationReply } = f.load("lib/conversation-store.ts");
  const text = "[同学乙]: 第一段\n\n$$x=1$$\n\n[同学甲]: 其他人的话\n\n[同学乙]: 第二段";
  assert.equal(conversationReply(text, { mode: "group" }).length, 3);
  const privateReply = conversationReply(text, scene);
  assert.equal(privateReply.length, 2);
  assert.match(privateReply[0].content, /\$\$x=1\$\$/);
  assert.equal(privateReply[1].content, "第二段");
  assert.throws(() => conversationReply("<think>only reasoning</think>", scene));
  assert.throws(() => conversationReply("[同学甲]: wrong speaker", scene));
});

test("concurrent retries generate and persist once; changed request and scene are rejected", async t => {
  const f = await fixture(t), store = f.load("lib/conversation-store.ts");
  let calls = 0;
  const generate = async () => { calls++; return "[同学乙]: 已保存"; };
  const results = await Promise.all(Array.from({ length: 4 }, () => store.saveConversationTurn(request, generate)));
  assert.equal(calls, 1);
  assert.equal(results.filter(r => r.replayed).length, 3);
  assert.equal((await store.readConversation(scene)).messages.length, 2);
  await assert.rejects(store.saveConversationTurn({ ...request, message: "不同" }, generate), /不一致/);
  await assert.rejects(store.saveConversationTurn({ ...request, targetCharacter: "同学甲" }, generate), /不一致/);
});

test("private normal and explicit records stay separate and empty output never persists", async t => {
  const f = await fixture(t), store = f.load("lib/conversation-store.ts");
  await store.saveConversationTurn(request, async () => "[同学乙]: NORMAL");
  await store.saveConversationTurn({ ...request, requestId: "explicit-test-001", chatMode: "explicit" }, async () => "[同学乙]: PRIVATE-EXPLICIT");
  assert.doesNotMatch(JSON.stringify(await store.readConversation(scene)), /PRIVATE-EXPLICIT/);
  await assert.rejects(store.saveConversationTurn({ ...request, requestId: "empty-test-001" }, async () => "<think>x</think>"));
  assert.equal((await store.readConversation(scene)).messages.length, 2);
});

test("failed transcript write retains generated result for a retry without a second model call", async t => {
  let fail = true;
  const wrapped = Object.assign({}, fs, { rename: async (from, to) => {
    if (fail && to.endsWith("private_同学乙.md")) throw new Error("simulated disk failure");
    return fs.rename(from, to);
  } });
  const f = await fixture(t, { "fs/promises": wrapped }), store = f.load("lib/conversation-store.ts");
  let calls = 0;
  const generate = async () => { calls++; return "[同学乙]: RECOVERED"; };
  await assert.rejects(store.saveConversationTurn(request, generate), /disk failure/);
  fail = false;
  await store.saveConversationTurn(request, generate);
  assert.equal(calls, 1);
  assert.equal((await store.readConversation(scene)).messages.length, 2);
});
