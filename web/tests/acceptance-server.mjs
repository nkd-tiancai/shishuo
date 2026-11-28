import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const web = fileURLToPath(new URL("../", import.meta.url));
const work = path.resolve(web, "../work/web-obsidian-20260920");
const root = path.join(work, `acceptance-${Date.now()}`), vault = path.join(root, "vault");
const port = Number(process.argv[2] || 3020);
if (!Number.isInteger(port) || port < 1024 || port > 65535 || !root.startsWith(work + path.sep)) throw new Error("Invalid acceptance paths or port");
await fs.mkdir(path.join(root, "web/data"), { recursive: true });
await fs.mkdir(path.join(root, "辅导/markdown"), { recursive: true });
await fs.mkdir(path.join(root, "辅导/teacher"), { recursive: true });
await fs.mkdir(path.join(vault, "Resources"), { recursive: true });
const source = "# 事件独立性\n只有 P(A∩B)=P(A)P(B) 才能说事件 A 和 B 独立。并非所有事件都独立。\n# 条件概率\n条件概率需要考虑已经发生的条件。";
await fs.writeFile(path.join(root, "辅导/markdown/probability.md"), source);
await fs.writeFile(path.join(vault, "Resources/独立写作.md"), "# 我的独立性理解\n我原来以为所有事件都独立，想在课堂核对。\n[[没有授权的私人日记]]");
await fs.writeFile(path.join(vault, "没有授权的私人日记.md"), "PRIVATE-FIXTURE-DO-NOT-READ");
const concept = { slug: "independence", title: "事件独立性", file: "probability.md", section: "事件独立性", concepts: ["独立性", "条件概率"], prerequisites: [], professor: "主讲教师", difficulty: 2 };
await fs.writeFile(path.join(root, "web/data/knowledge-index.json"), JSON.stringify({ knowledgeBases: { probability: { label: "验收概率论", description: "隔离模拟资料", concepts: { independence: concept }, order: ["independence"] } }, papers: [] }));
const calls = [];
let failCardsOnce = false;
const model = http.createServer(async (request, response) => {
  if (request.url === "/__calls") { response.setHeader("content-type", "application/json"); response.end(JSON.stringify(calls)); return; }
  if (request.url === "/__stop") { response.end("stopping"); setTimeout(() => stop(), 50); return; }
  if (request.url === "/__fail-cards-once") { failCardsOnce = true; response.end("armed"); return; }
  try {
    const chunks = []; for await (const chunk of request) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString()), text = body.messages.map(message => message.content).join("\n");
    if (text.includes("PRIVATE-FIXTURE-DO-NOT-READ")) throw new Error("Unauthorized fixture text reached model");
    calls.push({ model: body.model, text });
    let reply;
    if (text.includes("生成练习")) {
      const count = Number(text.match(/准确生成(\d)道/)?.[1] || 3);
      reply = JSON.stringify({ questions: Array.from({ length: count }, (_, i) => ({ prompt: `第${i + 1}题：事件独立的判断条件是什么？`, answer: "P(A∩B)=P(A)P(B)", hint: "比较交集概率与概率乘积", explanation: "独立性需要满足联合概率等于边缘概率之积。", concept: "独立性" })) });
    } else if (text.includes("批改练习")) {
      const answer = JSON.parse(text.match(/用户实际答案：(\"(?:[^\"\\]|\\.)*\")/)?.[1] || '""');
      const wrong = answer === "所有事件都独立";
      reply = JSON.stringify({ verdict: wrong ? "incorrect" : "correct", feedback: wrong ? "不能默认所有事件独立，需要验证乘积条件。" : "正确给出了独立性条件。", evidence: "材料给出的条件是 P(A∩B)=P(A)P(B)。" });
    } else if (text.includes("flashcards") || text.includes("闪卡")) {
      reply = JSON.stringify([{ question: "独立性的条件？", answer: "P(A∩B)=P(A)P(B)", concept: "独立性" }, { question: "所有事件独立吗？", answer: "不是。", concept: "独立性" }, { question: "判断时要检查什么？", answer: "联合概率与边缘概率之积。", concept: "独立性" }]);
      if (failCardsOnce) { reply = "deliberately-invalid-card-json"; failCardsOnce = false; }
    } else if (text.includes("日记") && !text.includes("多角色课堂")) {
      reply = "用户先提出所有事件是否独立，课堂纠正了这一理解，并给出了乘积条件。尚未验证迁移应用能力。";
    } else if (text.includes("知识库索引专家")) {
      reply = JSON.stringify({ title: "预览验收材料", concepts: ["独立性"], professor: "主讲教师", difficulty: 2 });
    } else if (text.includes("反向课堂") || text.includes("费曼")) {
      reply = "你能用自己的话说明，什么条件下两个事件才是独立的吗？";
    } else {
      const latest = body.messages.at(-1)?.content || "";
      reply = latest.includes("所有事件都独立")
        ? "**主讲教师**: 这里有个误区：并非所有事件都独立。需要验证 P(A∩B)=P(A)P(B)。\n\n**主讲教师**: 可以做一道随堂练习，也可以继续。"
        : "**主讲教师**: 独立性需要验证联合概率等于边缘概率的乘积。\n\n**同学甲**: 我会先检查条件，不直接假设独立。";
    }
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({ id: "acceptance-completion", object: "chat.completion", created: Math.floor(Date.now() / 1000), model: body.model, choices: [{ index: 0, message: { role: "assistant", content: reply }, finish_reason: "stop" }] }));
  } catch (error) { response.statusCode = 500; response.end(JSON.stringify({ error: { message: error.message } })); }
});
await new Promise(resolve => model.listen(0, "127.0.0.1", resolve));
const modelPort = model.address().port, baseURL = `http://127.0.0.1:${modelPort}/v1`;
const child = spawn(process.execPath, [path.join(web, "node_modules/next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", String(port)], { cwd: web, windowsHide: true, env: { ...process.env, CONTENT_ROOT: root, ELECTRON_DATA_DIR: "", ELECTRON_MODE: "", OBSIDIAN_VAULT_ROOT: vault, MINIMAX_API_KEY: "acceptance-not-real-key", DEEPSEEK_API_KEY: "acceptance-not-real-key", OPENAI_API_KEY: "acceptance-not-real-key", MINIMAX_BASE_URL: baseURL, DEEPSEEK_BASE_URL: baseURL, OPENAI_BASE_URL: baseURL }, stdio: ["ignore", "inherit", "inherit"] });
await fs.writeFile(path.join(work, "acceptance-runtime.json"), JSON.stringify({ root, vault, port, modelPort, pid: process.pid, childPid: child.pid }, null, 2));
console.log(JSON.stringify({ acceptanceRoot: root, port, modelPort }));
let stopping = false;
function stop() { if (stopping) return; stopping = true; child.kill(); model.close(); }
process.on("SIGINT", stop); process.on("SIGTERM", stop);
child.on("exit", code => { model.close(); process.exitCode = code || 0; });
