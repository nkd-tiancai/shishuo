import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import ts from "typescript";

// Compile actual backend modules with explicit in-memory dependencies.
async function loadTs(relative, mocks = {}) {
  const source = await readFile(new URL("../" + relative, import.meta.url), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const module = { exports: {} };
  new Function("require", "module", "exports", code)((name) => {
    assert.ok(Object.hasOwn(mocks, name), "Unexpected import: " + name);
    return mocks[name];
  }, module, module.exports);
  return module.exports;
}

const policy = await loadTs("lib/feynman-policy.ts");
const sanitize = await loadTs("lib/feynman-sanitize.ts");
const dimension = (score = 0.8) => ({ score, evidence: "来自用户讲解", missing: "" });
const validReply = () => ({
  clarity: dimension(),
  completeness: dimension(),
  depth: dimension(),
  goldenEggContent: "向量归一化：保持方向，将长度变为 1。",
  sourceRef: "p1",
});
const message = (content, role = "user") => ({
  id: content, role, content, timestamp: 1,
});

async function harness(initial = {}) {
  let sessions = [{
    id: "session-1", lessonSlug: "vectors", petName: "学习伙伴",
    petPersonality: "curious", startedAt: 1, endedAt: null,
    messages: [message("先解释向量的长度。"), message("再说明长度和方向的关系。")],
    ...initial,
  }];
  let writes = 0;
  let modelCalls = 0;
  let reply = JSON.stringify(validReply());
  const store = await loadTs("lib/feynman-session-store.ts", {
    crypto: { randomUUID: () => "unused-id" },
    "./server-storage": {
      readFeynmanSessions: async () => structuredClone(sessions),
      writeFeynmanSessions: async (value) => { writes++; sessions = structuredClone(value); },
      readPetState: async () => null,
      fileLock: { run: async (_key, action) => action() },
    },
    "./feynman-sanitize": sanitize,
    "./feynman-policy": policy,
    "./pet-dialogue-store": {},
  });
  const extractor = await loadTs("lib/egg-extractor.ts", {
    "./llm-router": {
      routeForFeynman: () => "fake",
      chat: async (_model, _messages, options) => { assert.equal(options.purpose, "feynman"); modelCalls++; return reply; },
    },
    "./textbook-segments": {
      loadSegments: async () => [{ id: "p1", index: 1, content: "教材原文" }],
      formatSegmentsForPrompt: () => "教材原文",
    },
    "./knowledge-index": { getConcept: () => ({ title: "向量" }) },
  });
  const routes = {};
  const mocks = {
    "next/server": {
      NextResponse: { json: (body, init) => ({ body, status: init?.status ?? 200 }) },
    },
    "@/lib/feynman-session-store": store,
    "@/lib/feynman-policy": policy,
    "@/lib/egg-extractor": extractor,
    "@/lib/knowledge-index": { getConcept: () => ({ title: "向量" }) },
    "@/lib/golden-egg-store": { getEggBySessionId: async () => null },
    "@/lib/reward": {},
    "@/lib/pet-derivations": {},
    "@/lib/server-storage": { readPetState: async () => null },
  };
  for (const action of ["evaluate", "end"]) {
    routes[action] = await loadTs("app/api/feynman/sessions/[id]/" + action + "/route.ts", mocks);
  }
  return {
    store,
    call: (action) => routes[action].POST({}, { params: Promise.resolve({ id: "session-1" }) }),
    setReply: (value) => { reply = value; },
    state: () => ({ session: structuredClone(sessions[0]), writes, modelCalls }),
  };
}

test("有效讲解不包含开场、空白、宠物或系统消息", () => {
  const valid = message("有效讲解");
  assert.deepEqual(policy.getFeynmanUserMessages([
    message("(开始会话)"), message("  (开始会话)  "), message(" \n\t "),
    message("宠物提问", "pet"), message("系统说明", "system"), valid,
  ]), [valid]);
});

test("一次有效讲解无法评价或结束，且不会调用模型或保存快照", async () => {
  const h = await harness({ messages: [
    message("(开始会话)"), message("唯一的一次有效讲解"), message("   "),
  ] });
  const evaluation = await h.call("evaluate");
  const ending = await h.call("end");
  assert.equal(evaluation.status, 400);
  assert.equal(evaluation.body.reason, "insufficient-turns");
  assert.equal(ending.status, 400);
  assert.equal(ending.body.reason, "insufficient-turns");
  assert.equal(h.state().modelCalls, 0);
  assert.equal(h.state().writes, 0);
});

test("两次有效讲解正常评价并可结束，重复调用保持幂等", async () => {
  const h = await harness();
  const first = await h.call("evaluate");
  assert.equal(first.status, 200);
  assert.ok(Math.abs(first.body.eval.overall - 0.8) < 1e-9);
  assert.equal(first.body.goldenEggDraft.sourceRef, "p1");
  assert.deepEqual(await h.call("evaluate"), first);
  assert.equal(h.state().modelCalls, 1);
  assert.equal(h.state().writes, 1);
  assert.equal((await h.call("end")).status, 200);
  assert.notEqual(h.state().session.endedAt, null);
  assert.equal((await h.call("end")).status, 200);
  assert.equal(h.state().writes, 2);
});

test("模型输出无法解析时不固化评分，随后重试能够成功", async () => {
  const h = await harness();
  h.setReply("invalid model output");
  const failed = await h.call("evaluate");
  assert.equal(failed.status, 502);
  assert.equal(failed.body.retryable, true);
  assert.match(failed.body.error, /讲解已保留/);
  assert.equal(h.state().session.evalSnapshot, undefined);
  assert.equal(h.state().writes, 0);
  assert.equal(h.state().session.messages.length, 2);
  h.setReply(JSON.stringify(validReply()));
  assert.equal((await h.call("evaluate")).status, 200);
  assert.equal(h.state().modelCalls, 2);
  assert.equal(h.state().writes, 1);
});

test("JSON 缺字段、无效分数或不可保存的草稿均可重试", async () => {
  const badReplies = [
    {},
    { ...validReply(), depth: { score: 0.5 } },
    { ...validReply(), clarity: dimension(-0.1) },
    { ...validReply(), clarity: dimension(1.1) },
    { ...validReply(), clarity: dimension("0.8") },
    { ...validReply(), goldenEggContent: " " },
    { ...validReply(), goldenEggContent: "字".repeat(201) },
  ];
  for (const reply of badReplies) {
    const h = await harness();
    h.setReply(JSON.stringify(reply));
    const failed = await h.call("evaluate");
    assert.equal(failed.status, 502);
    assert.equal(failed.body.retryable, true);
    assert.equal(h.state().writes, 0);
  }
});

test("旧版失败快照不会继续锁定会话，重新评价后保存有效结果", async () => {
  const failedDimension = { score: 0.5, evidence: "无法解析 LLM 响应", missing: "评价失败" };
  const h = await harness({
    evalSnapshot: {
      clarity: failedDimension, completeness: failedDimension,
      depth: failedDimension, overall: 0.5,
    },
    goldenEggDraft: { content: "评价失败，请重试", sourceRef: null },
  });
  assert.equal((await h.store.getSession("session-1")).evalSnapshot, undefined);
  assert.equal(h.state().writes, 0);
  assert.equal((await h.call("evaluate")).status, 200);
  assert.equal(h.state().modelCalls, 1);
  assert.equal(h.state().writes, 1);
  assert.notEqual(h.state().session.goldenEggDraft.content, "评价失败，请重试");
});

test("读取和追加会话保留英文讲解与用户标签，只清洗宠物回复", async () => {
  const english = "I need to normalize the vector before computing its direction.";
  const literal = "<think>这是用户正在解释的标签</think>";
  const h = await harness({ messages: [
    message(english), message(literal), message("<think>hidden</think>宠物提问", "pet"),
  ] });
  const before = await h.store.getSession("session-1");
  assert.equal(before.messages[0].content, english);
  assert.equal(before.messages[1].content, literal);
  assert.equal(before.messages[2].content, "宠物提问");
  await h.store.appendMessage("session-1",
    message("I should explain why this works."),
    message("<think>hidden</think>请继续。", "pet"));
  const saved = h.state().session.messages;
  assert.equal(saved[0].content, english);
  assert.equal(saved[1].content, literal);
  assert.equal(saved[3].content, "I should explain why this works.");
  assert.equal(saved[4].content, "请继续。");
});

test("底层 JSON 读取同样只清洗宠物消息，避免上层恢复前丢失用户内容", async () => {
  const english = "I need to normalize the vector.";
  const sessions = [{ messages: [
    message(english), message("<think>hidden</think>你好", "pet"),
  ] }];
  const storage = await loadTs("lib/server-storage.ts", {
    "fs/promises": { readFile: async () => JSON.stringify(sessions) },
    path,
    "./validators": { validateFeynmanSessionsArray: (value) => value },
    "./env": { PATHS: { feynmanSessions: "memory-only.json" } },
    "./file-lock": {},
    "./feynman-sanitize": sanitize,
  });
  const restored = await storage.readFeynmanSessions();
  assert.equal(restored[0].messages[0].content, english);
  assert.equal(restored[0].messages[1].content, "你好");
});
