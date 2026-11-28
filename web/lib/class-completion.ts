import fs from "fs/promises";
import path from "path";
import { createHash, randomUUID } from "crypto";
import { pathOrThrow } from "./env";
import { getConcept } from "./knowledge-index";
import { learningIdentity, readLearningRecord } from "./learning-records";
import { readTextbookChapter } from "./file-reader";
import { markConceptLearned } from "./progress-store";
import { fileLock, readJsonFile, writeJsonFile } from "./server-storage";
import { chat } from "./llm-router";
import { extractJson } from "./llm-json";
import { stripModelReasoning } from "./model-output";

type Step = { status: "pending" | "done" | "failed" | "skipped"; error?: string };
export interface ClassCompletion {
  completionId: string; conceptSlug: string; conceptTitle: string; createdAt: number;
  source: string; summary: string; diary: string;
  requestIds?: string[];
  flashcards: Array<{ question: string; answer: string; concept?: string }>;
  steps: { progress: Step; diary: Step; flashcards: Step };
}
export class CompletionError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
function completionFile(id: string) {
  if (!/^[a-f0-9]{64}$/.test(id)) throw new CompletionError("无效的整理标识");
  return path.join(pathOrThrow("webDataDir"), "class-completions-v2", `${id}.json`);
}
export async function readCompletion(id: string) {
  const result = await readJsonFile<ClassCompletion | null>(completionFile(id), null);
  if (!result) throw new CompletionError("整理记录不存在", 404);
  if (result.completionId !== id || !result.steps || typeof result.summary !== "string") throw new CompletionError("整理记录损坏，已停止写入", 500);
  return result;
}
export async function listCompletions(conceptSlug: string) {
  const directory = path.join(pathOrThrow("webDataDir"), "class-completions-v2");
  let files: string[];
  try { files = await fs.readdir(directory); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return []; throw error; }
  const records: Array<Pick<ClassCompletion, "completionId" | "conceptSlug" | "createdAt" | "steps">> = [];
  for (const file of files.filter(file => /^[a-f0-9]{64}\.json$/.test(file))) {
    const task = await readCompletion(file.slice(0, -5));
    if (task.conceptSlug === conceptSlug) records.push({ completionId: task.completionId, conceptSlug, createdAt: task.createdAt, steps: task.steps });
  }
  return records.sort((a, b) => b.createdAt - a.createdAt);
}
async function appendOnce(name: string, id: string, content: string) {
  const file = path.join(pathOrThrow("teacherDir"), name);
  await fileLock.run(file, async () => {
    let original = "";
    try { original = await fs.readFile(file, "utf8"); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
    const marker = `<!-- socratopia-completion:${id} -->`;
    if (original.includes(marker)) return;
    await fs.mkdir(path.dirname(file), { recursive: true });
    const temporary = `${file}.tmp.${randomUUID()}`;
    try {
      await fs.writeFile(temporary, original + `\n\n${content}\n${marker}\n`, "utf8");
      await fs.rename(temporary, file);
    } finally { await fs.unlink(temporary).catch(() => {}); }
  });
}
export async function completeClass(input: { conceptSlug: string; completionId?: string; generateFlashcards?: boolean }) {
  const concept = getConcept(input.conceptSlug);
  if (!concept) throw new CompletionError("课程不存在", 404);
  let initial: ClassCompletion;
  if (input.completionId) {
    initial = await readCompletion(input.completionId);
    if (initial.conceptSlug !== input.conceptSlug) throw new CompletionError("整理记录不属于本课程", 409);
  } else {
    const record = await readLearningRecord(learningIdentity("classroom", input.conceptSlug));
    if (!record.messages.some(m => m.role === "user")) throw new CompletionError("本课没有可整理的实际对话");
    const summary = record.messages.map(m => `[${m.role}]: ${m.content}`).join("\n\n");
    const completionId = createHash("sha256").update(JSON.stringify([input.conceptSlug, record.messages])).digest("hex");
    initial = { completionId, conceptSlug: input.conceptSlug, conceptTitle: concept.title, source: record.file, summary, requestIds: record.requestIds, createdAt: Date.now(), diary: "", flashcards: [],
      steps: { progress: { status: "pending" }, diary: { status: "pending" }, flashcards: { status: input.generateFlashcards === false ? "skipped" : "pending" } } };
  }
  const file = completionFile(initial.completionId);
  return fileLock.run(file, async () => {
    const existing = await readJsonFile<ClassCompletion | null>(file, null);
    const task = existing ? await readCompletion(initial.completionId) : initial;
    await writeJsonFile(file, task);
    const date = new Date(task.createdAt).toLocaleDateString("sv-SE");
    const evidence = task.summary.length > 24000 ? `（较早部分略去，以下仅为最近对话，不代表整课已掌握）\n${task.summary.slice(-24000)}` : task.summary;
    async function step(name: keyof ClassCompletion["steps"], work: () => Promise<void>) {
      if (["done", "skipped"].includes(task.steps[name].status)) return;
      try { await work(); task.steps[name] = { status: "done" }; }
      catch (error) {
        console.error(`[class-completion:${name}]`, error);
        task.steps[name] = { status: "failed", error: `${name === "progress" ? "进度保存" : name === "diary" ? "日记整理或保存" : "闪卡生成或保存"}失败，可单独重试` };
      }
      await writeJsonFile(file, task);
    }
    await step("progress", async () => {
      await appendOnce("progress.md", task.completionId, `| ${date} | ${concept.title}（${concept.slug}） | 已结束本次课堂，非掌握认证 |`);
      await markConceptLearned(concept.slug, Date.now());
    });
    await step("diary", async () => {
      if (!task.diary) {
        const reply = await chat("minimax", [{ role: "user", content: `根据实际课堂记录整理学习日记。区分用户原话、教师解释、已经纠正的错误和待解决问题。不要虚构感受、顿悟、用户回答或完成程度；教师旧说法也可能错误。不代用户写第一人称感受。只整理记录有依据的内容，缺失处标为待补。输出中文Markdown正文。\n课程：${concept.title}\n实际记录：\n${evidence}` }], { temperature: 0.2, maxTokens: 2048 });
        const clean = stripModelReasoning(reply).trim();
        if (!clean) throw new Error("Empty diary");
        task.diary = `> AI依据实际课堂整理；不是逐字原文，也不是掌握认证。来源：${task.source}\n\n${clean}`;
        await writeJsonFile(file, task);
      }
      await appendOnce("diary.md", task.completionId, `## ${date} - Web 课堂 · ${concept.title}\n\n### 课堂收获\n${task.diary}`);
    });
    await step("flashcards", async () => {
      if (!task.flashcards.length) {
        const textbook = concept.materialType === "note" ? "没有已核对教材；这是笔记主题，仅从实际课堂提炼待核对的复习要点，不把个人猜想当作正确结论，不虚构引用。" : await readTextbookChapter(concept.file, concept.sections ?? concept.section);
        const reply = await chat("minimax", [{ role: "user", content: `依据教材和实际对话生成3至8张概念闪卡。定义、适用条件与易混点优先，推导练习不要压缩成记忆卡。历史老师回答可能有误，以可核对的教材为依据；不编造用户已经掌握。仅返回严格JSON数组：[ {"question":"问题","answer":"答案","concept":"本卡考点"} ]。\n课程：${concept.title}\n教材：${textbook.slice(0, 14000)}\n课堂：${evidence}` }], { temperature: 0.3, maxTokens: 3072 });
        const cards = extractJson<unknown>(reply, null);
        if (!Array.isArray(cards) || !cards.length || cards.length > 12 || cards.some(c => typeof c?.question !== "string" || !c.question.trim() || typeof c?.answer !== "string" || !c.answer.trim())) throw new Error("Invalid flashcards");
        task.flashcards = cards.map(c => ({ question: c.question.trim(), answer: c.answer.trim(), concept: typeof c.concept === "string" && c.concept.trim() ? c.concept.trim().slice(0, 200) : concept.title }));
        await writeJsonFile(file, task);
      }
      await writeJsonFile(path.join(pathOrThrow("teacherDir"), "flashcards", `${task.completionId}.json`), { completionId: task.completionId, conceptSlug: concept.slug, conceptTitle: concept.title, createdAt: task.createdAt, source: task.source, flashcards: task.flashcards });
    });
    return task;
  });
}
