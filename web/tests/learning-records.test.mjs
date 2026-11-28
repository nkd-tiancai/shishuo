import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { sourceLoader } from "./source-loader.mjs";

async function fixture(t, extraMocks = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "socratopia-record-test-"));
  const PATHS = { tutoringRoot: path.join(root, "tutoring"), teacherDir: path.join(root, "tutoring", "teacher"), markdownDir: path.join(root, "tutoring", "markdown"), webDataDir: path.join(root, "web", "data"), knowledgeIndex: path.join(root, "web", "data", "knowledge-index.json") };
  for (const dir of [PATHS.teacherDir, PATHS.markdownDir, PATHS.webDataDir]) await fs.mkdir(dir, { recursive: true });
  const concepts = Object.fromEntries(["alpha", "beta"].map(slug => [slug, { slug, title: slug === "alpha" ? "感知机" : "条件概率", file: slug + ".md", section: "## 1.1", concepts: [slug], prerequisites: [], professor: "助教", difficulty: 1 }]));
  const index = { knowledgeBases: { test: { label: "Test", concepts, order: ["alpha", "beta"] } }, papers: [{ slug: "paper-a", title: "Paper A" }] };
  await fs.writeFile(PATHS.knowledgeIndex, JSON.stringify(index));
  await fs.writeFile(path.join(PATHS.markdownDir, "alpha.md"), "## 1.1 感知机\n正确的本课教材\n## 1.2 其他章节\n不该读取");
  t.after(async () => { assert.ok(path.basename(root).startsWith("socratopia-record-test-")); await fs.rm(root, { recursive: true, force: true }); });
  const env = { PATHS, pathOrThrow: key => PATHS[key], IS_ELECTRON: false };
  const load = sourceLoader({ "./env": env, "@/lib/env": env, ...extraMocks });
  return { root, PATHS, load, index, ...load("lib/learning-records.ts") };
}

const response = () => [{ role: "助教", content: "你如何理解 \\(w^T x\\)？\n\n$$\nx = 1\n$$", timestamp: Date.now() }];

test("manual edits during generation are not overwritten", async t => {
  const f = await fixture(t), identity = f.learningIdentity("classroom", "alpha");
  await f.recordLearningTurn(identity, "original-123", "开始", async () => response());
  const file = path.join(f.PATHS.teacherDir, "课堂记录", "感知机.md");
  await assert.rejects(f.recordLearningTurn(identity, "changed-123", "继续", async () => {
    await fs.appendFile(file, "\n手动新增的笔记\n");
    return response();
  }), { status: 409 });
  assert.match(await fs.readFile(file, "utf8"), /手动新增的笔记/);
});

test("course ownership metadata never leaks into a legacy message", async t => {
  const f = await fixture(t);
  const messages = f.load("lib/transcript-format.ts").parseTranscript("**[user]** (2026-09-07T00:00:00Z)\n旧问题\n<!-- socratopia-course:abc -->\n");
  assert.equal(messages[0].content, "旧问题");
});

test("class completion retries are idempotent and never rewrite another diary", async t => {
  const f = await fixture(t);
  const { handleClassEnd } = f.load("lib/state-persist.ts");
  await Promise.all(Array.from({ length: 5 }, () => handleClassEnd("alpha", "感知机", "同一次对话", "助教", "评价", "我的本课日记", "充实")));
  await handleClassEnd("beta", "概率", "另一课", "主讲教师", "评价", "另一课日记", "好");
  const diary = await fs.readFile(path.join(f.PATHS.teacherDir, "diary.md"), "utf8");
  assert.equal(diary.split("我的本课日记").length - 1, 1);
  assert.equal(diary.split("另一课日记").length - 1, 1);
});

test("same request concurrently and after reload is saved/generated once", async t => {
  const f = await fixture(t);
  const identity = f.learningIdentity("classroom", "alpha");
  let calls = 0;
  const generate = async () => { calls++; await new Promise(r => setTimeout(r, 10)); return response(); };
  const results = await Promise.all(Array.from({ length: 8 }, () => f.recordLearningTurn(identity, "request-12345", "开始", generate)));
  assert.equal(calls, 1);
  assert.ok(results.every(r => r.messages.length === 2));
  const restarted = sourceLoader({ "./env": { PATHS: f.PATHS, pathOrThrow: k => f.PATHS[k] } })("lib/learning-records.ts");
  await restarted.recordLearningTurn(identity, "request-12345", "开始", () => assert.fail("must not regenerate"));
  assert.equal((await restarted.readLearningRecord(identity)).messages.length, 2);
});

test("distinct turns with identical wording are kept and belong only to selected course", async t => {
  const f = await fixture(t);
  const a = f.learningIdentity("classroom", "alpha"), b = f.learningIdentity("classroom", "beta");
  await f.recordLearningTurn(a, "request-11111", "为什么", async () => response());
  await f.recordLearningTurn(a, "request-22222", "为什么", async history => { assert.equal(history.length, 2); return response(); });
  assert.equal((await f.readLearningRecord(a)).messages.length, 4);
  assert.equal((await f.readLearningRecord(b)).messages.length, 0);
});

test("failed generation saves no partial transcript and request can retry", async t => {
  const f = await fixture(t), identity = f.learningIdentity("classroom", "alpha");
  await assert.rejects(f.recordLearningTurn(identity, "request-33333", "保留我", async () => { throw new Error("offline"); }));
  assert.equal((await f.readLearningRecord(identity)).exists, false);
  const saved = await f.recordLearningTurn(identity, "request-33333", "保留我", async () => response());
  assert.equal(saved.messages.length, 2);
  await assert.rejects(f.recordLearningTurn(identity, "request-33333", "不同内容", async () => response()), { status: 409 });
});

test("same-title courses get separate files and title changes retain identity", async t => {
  const f = await fixture(t);
  f.index.knowledgeBases.test.concepts.beta.title = "感知机";
  await fs.writeFile(f.PATHS.knowledgeIndex, JSON.stringify(f.index));
  const a = f.learningIdentity("classroom", "alpha"), b = f.learningIdentity("classroom", "beta");
  const first = await f.recordLearningTurn(a, "request-44444", "A", async () => response());
  const second = await f.recordLearningTurn(b, "request-55555", "B", async () => response());
  assert.notEqual(first.file, second.file);
  assert.equal((await f.readLearningRecord({ ...a, title: "改名后" })).file, first.file);
});

test("memory must not match a filename prefix or another paper", async t => {
  const f = await fixture(t);
  const dir = path.join(f.PATHS.teacherDir, "课堂记录");
  await fs.mkdir(dir);
  await fs.writeFile(path.join(dir, "论文-Paper A Extended.md"), "# 错误的记忆");
  const memory = await f.readLearningRecord(f.learningIdentity("paper", "paper-a"));
  assert.equal(memory.exists, false);
  assert.doesNotMatch(memory.excerpt, /错误/);
});

test("corrupt record path fails visibly instead of silently claiming no memory", async t => {
  const f = await fixture(t);
  await fs.mkdir(path.join(f.PATHS.teacherDir, "课堂记录", "感知机.md"), { recursive: true });
  await assert.rejects(f.readLearningRecord(f.learningIdentity("classroom", "alpha")));
});

test("new lesson prompt pins selected course, does not inject global progress, and includes only its own history", async t => {
  const f = await fixture(t);
  await fs.writeFile(path.join(f.PATHS.teacherDir, "progress.md"), "下一课继续旧贝叶斯讨论");
  const built = await f.load("lib/context-builder.ts").buildClassroomContext("alpha", "开始", "[user]: 感知机问题");
  assert.match(built.systemPrompt, /课程标识：alpha/);
  assert.match(built.systemPrompt, /正确的本课教材/);
  assert.doesNotMatch(built.systemPrompt, /下一课继续旧贝叶斯讨论|不该读取/);
  assert.equal(built.messages.filter(m => m.role === "user").length, 1);
});

test("legacy cleanup removes only growing snapshot prefixes, preserving original notes and repeated new remarks", async t => {
  const { load } = await fixture(t);
  const { deduplicateLegacyTranscript, parseTranscript } = load("lib/transcript-format.ts");
  const turn = (role, text) => `**[${role}]** (2026/9/7 10:00:00)\n${text}\n\n`;
  const prefix = turn("user", "为什么") + turn("助教", "想一想");
  const content = "# 本课\n\n## 手写笔记\n必须保留\n\n## 2026-09-07 10:00\n\n" + prefix + "## 2026-09-07 10:01\n\n" + prefix + turn("user", "为什么") + turn("助教", "另一个角度");
  const cleaned = deduplicateLegacyTranscript(content);
  assert.equal(cleaned.removed, 2);
  assert.match(cleaned.content, /必须保留/);
  assert.equal(parseTranscript(cleaned.content).length, 4);
  assert.equal(parseTranscript(cleaned.content).filter(m => m.content === "为什么").length, 2);
  assert.equal(deduplicateLegacyTranscript(cleaned.content).removed, 0);
});

test("real chat HTTP handler ignores client-supplied other-course history and persists before returning", async t => {
  let prompt = "";
  const f = await fixture(t, { "@/lib/llm-router": { routeForClassroom: () => "minimax", chat: async (_provider, messages) => { prompt = JSON.stringify(messages); return "**助教**：先解释 \\(x\\)\n\n$$\ny=2\n$$\n**同学甲**：为什么？"; } } });
  const api = f.load("app/api/chat/route.ts");
  const result = await api.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({ conceptSlug: "alpha", requestId: "request-99999", message: "开始", history: "不要带入的旧课程" }) }));
  assert.equal(result.status, 200);
  const body = await result.json();
  assert.equal(body.messages.length, 3);
  assert.doesNotMatch(prompt, /不要带入的旧课程/);
  assert.match(body.messages[1].content, /\$\$\ny=2\n\$\$/);
  const md = await fs.readFile(path.join(f.PATHS.teacherDir, "课堂记录", "感知机.md"), "utf8");
  assert.match(md, /request-99999/);
});
