import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { sourceLoader } from "./source-loader.mjs";

async function fixture(t, extraMocks = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "socratopia-classroom-"));
  const PATHS = {
    tutoringRoot: path.join(root, "tutoring"),
    teacherDir: path.join(root, "tutoring", "teacher"),
    markdownDir: path.join(root, "tutoring", "markdown"),
    webDataDir: path.join(root, "web", "data"),
    knowledgeIndex: path.join(root, "web", "data", "knowledge-index.json"),
  };
  for (const dir of [PATHS.teacherDir, PATHS.markdownDir, PATHS.webDataDir]) {
    await fs.mkdir(dir, { recursive: true });
  }
  const concepts = Object.fromEntries(["mlp", "probability"].map(slug => [slug, {
    slug, title: slug, file: `${slug}.md`, section: "## 1.1", concepts: [slug],
    prerequisites: [], professor: "九雀", difficulty: 2,
  }]));
  await fs.writeFile(PATHS.knowledgeIndex, JSON.stringify({ knowledgeBases: { test: { concepts, order: Object.keys(concepts) } }, papers: [] }));
  await fs.writeFile(path.join(PATHS.markdownDir, "mlp.md"), "## 1.1 本课\nSELECTED_TEXTBOOK\n## 1.2 别的课\nOTHER_TEXTBOOK");
  const write = (file, content) => fs.writeFile(path.join(PATHS.teacherDir, file), content);
  await write("小华.md", "# 小华\n严谨、简洁。\n## 2026-05-10 私聊\nPROFILE_PRIVATE_SECRET");
  await write("牢施.md", "# 牢施\n机敏、有主见，适度嘴硬。");
  const env = { PATHS, pathOrThrow: key => PATHS[key], IS_ELECTRON: false };
  const load = sourceLoader({ "./env": env, "@/lib/env": env, ...extraMocks });
  t.after(async () => {
    assert.equal(path.dirname(root), os.tmpdir());
    assert.ok(path.basename(root).startsWith("socratopia-classroom-"));
    await fs.rm(root, { recursive: true, force: true });
  });
  return { root, PATHS, load, write };
}

function transcript(user, character, reply, timestamp = "2026-09-18T10:00:00Z") {
  return `**[user]** (${timestamp})\n${user}\n\n**[${character}]** (${timestamp})\n${reply}\n`;
}

test("a persisted classroom interaction follows the same character into private chat and the next lesson", async t => {
  const f = await fixture(t);
  const store = f.load("lib/learning-records.ts");
  await store.recordLearningTurn(store.learningIdentity("classroom", "probability"), "relationship-123", "牢施，谢谢你陪我把题做完，下课一起复习吧", async () => [
    { role: "牢施", content: "说定了，等你。", timestamp: Date.now() },
  ]);
  const builder = f.load("lib/context-builder.ts");
  for (const prompt of [
    (await builder.buildGroupChatContext("还记得我们的约定吗", "", "private", "牢施")).systemPrompt,
    (await builder.buildClassroomContext("mlp", "开始", "")).systemPrompt,
  ]) {
    assert.match(prompt, /下课一起复习/);
    assert.match(prompt, /说定了，等你/);
    assert.doesNotMatch(prompt, /（初次对话）/);
  }
});

test("public contexts do not read private bodies or expose private logs embedded in a profile", async t => {
  const f = await fixture(t);
  await f.write("private_牢施.md", transcript("LAOSHI_SECRET", "牢施", "LAOSHI_PRIVATE_REPLY"));
  await f.write("private_小华.md", transcript("XIAOHUA_SECRET", "小华", "XIAOHUA_PRIVATE_REPLY"));
  await f.write("private_小华(2).md", "EXPLICIT_SECRET");
  const env = { PATHS: f.PATHS, pathOrThrow: key => f.PATHS[key], IS_ELECTRON: false };
  const guardedFs = { ...fs, readFile: async (file, ...args) => {
    assert.ok(!path.basename(String(file)).startsWith("private_"), "public prompts must not read private bodies");
    return fs.readFile(file, ...args);
  } };
  const builder = sourceLoader({ "./env": env, "@/lib/env": env, "fs/promises": guardedFs })("lib/context-builder.ts");
  for (const prompt of [
    (await builder.buildClassroomContext("mlp", "开始", "")).systemPrompt,
    (await builder.buildGroupChatContext("大家好", "")).systemPrompt,
  ]) {
    assert.doesNotMatch(prompt, /SECRET|PRIVATE_REPLY/);
    assert.match(prompt, /私下交流/);
  }
});

test("normal private chat includes its own history and milestones but not another character's secrets", async t => {
  const f = await fixture(t);
  await f.write("private_牢施.md", transcript("OWN_PRIVATE_MESSAGE", "牢施", "OWN_PRIVATE_REPLY"));
  await f.write("private_小华.md", transcript("OTHER_SECRET", "小华", "OTHER_PRIVATE_REPLY"));
  await f.write("private_牢施(2).md", "EXPLICIT_SECRET");
  await f.write("milestone_牢施.json", JSON.stringify({ currentState: "愿意坦诚接受关心", milestones: [{ summary: "已有共同约定" }] }));
  const prompt = (await f.load("lib/context-builder.ts").buildGroupChatContext("你好", "", "private", "牢施", "normal")).systemPrompt;
  assert.match(prompt, /OWN_PRIVATE_REPLY/);
  assert.match(prompt, /愿意坦诚接受关心/);
  assert.doesNotMatch(prompt, /OTHER_SECRET|OTHER_PRIVATE_REPLY|EXPLICIT_SECRET|初次对话/);
});

test("a new saved group exchange is visible immediately without waiting for the teacher cache", async t => {
  const f = await fixture(t);
  const builder = f.load("lib/context-builder.ts");
  await builder.buildGroupChatContext("之前", "", "private", "牢施");
  await f.write("wechat_group.md", transcript("牢施，谢谢你一直陪着我", "牢施", "NEW_SHARED_MEMORY"));
  assert.match((await builder.buildGroupChatContext("之后", "", "private", "牢施")).systemPrompt, /NEW_SHARED_MEMORY/);
});

test("an earlier promise in the current lesson survives the recent teaching history window", async t => {
  const f = await fixture(t);
  const store = f.load("lib/learning-records.ts");
  await store.recordLearningTurn(store.learningIdentity("classroom", "mlp"), "promise-123", "牢施，下课等我一起复习", async () => [
    { role: "牢施", content: "EARLIER_PROMISE_ACCEPTED", timestamp: Date.now() },
  ]);
  const prompt = (await f.load("lib/context-builder.ts").buildClassroomContext("mlp", "继续计算", "[九雀]: 最近只讨论计算")).systemPrompt;
  assert.match(prompt, /EARLIER_PROMISE_ACCEPTED/);
});

test("backup markers are not passed to the model as a character's words", async t => {
  const f = await fixture(t);
  const backup = f.load("app/api/backup/route.ts");
  for (let i = 0; i < 2; i++) {
    const result = await backup.POST(new Request("http://localhost/api/backup", { method: "POST", body: JSON.stringify({
      type: "groupchat", messages: [
        { role: "user", content: `牢施，谢谢你 ${i}`, timestamp: Date.now() + i },
        { role: "牢施", content: `GROUP_REPLY_${i}`, timestamp: Date.now() + i },
      ],
    }) }));
    assert.equal(result.status, 200);
  }
  const prompt = (await f.load("lib/context-builder.ts").buildGroupChatContext("接着聊", "", "private", "牢施")).systemPrompt;
  assert.match(prompt, /GROUP_REPLY_0/);
  assert.match(prompt, /GROUP_REPLY_1/);
  assert.doesNotMatch(prompt, /<!-- socratopia-backup:/);
});

test("classroom prompt permits teaching and has no forced acting or premature peer answers", async t => {
  const f = await fixture(t);
  await f.write("teaching_policy.md", "TEACHING_POLICY_MARKER：先解释后提问。");
  await f.write("lesson_mlp.md", "LESSON_CORRECTION_MARKER：常数映射仍是仿射映射。");
  const { systemPrompt } = await f.load("lib/context-builder.ts").buildClassroomContext("mlp", "听不懂这个比喻", "[九雀]: HISTORICAL_WRONG_ANSWER");
  assert.match(systemPrompt, /TEACHING_POLICY_MARKER/);
  assert.match(systemPrompt, /LESSON_CORRECTION_MARKER/);
  assert.match(systemPrompt, /SELECTED_TEXTBOOK/);
  assert.match(systemPrompt, /每三到四个正常教学回合/);
  assert.match(systemPrompt, /两人合计通常一到两条短发言/);
  assert.match(systemPrompt, /有待用户回答的问题时不插入同学对话/);
  assert.match(systemPrompt, /不为了凑频率编造错误/);
  assert.doesNotMatch(systemPrompt, /OTHER_TEXTBOOK|全程用问题引导学生，不直接给答案|各自至少出场1次|至少有一个学生角色有情绪反应|可抢在用户之前/);
  assert.ok(systemPrompt.lastIndexOf("LESSON_CORRECTION_MARKER") > systemPrompt.indexOf("HISTORICAL_WRONG_ANSWER"));
});

test("long group prompts are not duplicated by the API and invalid private targets are rejected", async t => {
  let calls = 0;
  const f = await fixture(t, {
    "@/lib/llm-router": {
      routeForGroupChat: () => "minimax", routeForPrivateExplicit: () => "minimax",
      chat: async (_type, messages) => {
        calls++;
        assert.equal(messages.filter(m => m.role === "system").length, 1);
        return "[牢施]: 收到。";
      },
    },
  });
  const api = f.load("app/api/chat/group/route.ts");
  const request = body => new Request("http://localhost/api/chat/group", { method: "POST", body: JSON.stringify(body) });
  assert.equal((await api.POST(request({ message: "继续", history: "X".repeat(40000) }))).status, 200);
  assert.equal((await api.POST(request({ message: "你好", mode: "private", targetCharacter: "../小华" }))).status, 400);
  assert.equal(calls, 1);
});
