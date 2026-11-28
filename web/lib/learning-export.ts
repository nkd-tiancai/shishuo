import path from "path";
import { getConcept } from "./knowledge-index";
import { readCompletion } from "./class-completion";
import { readPractice } from "./practice-store";
import { pathOrThrow } from "./env";
import { readJsonFile, writeJsonFile } from "./server-storage";
import { noteHash, NoteError, listNoteLinks, type NotePreview } from "./obsidian-store";
import { listExports, publishGenerated, type GeneratedDocument, type ExportApproval } from "./obsidian-export";
import { DEFAULT_VAULT, OUTPUT_RELATIVE } from "./obsidian-paths";
import { readDesktopProviders } from "./desktop-providers";

const labels = { reference: "参考资料", understanding: "我的理解", discussion: "待讨论问题" };
const verdicts = { correct: "正确", partial: "部分正确", incorrect: "错误", uncertain: "无法判断" };
function appLink(label: string, slug: string, route = "/", practiceId?: string) {
  if (process.env.SOCRATOPIA_DESKTOP === "1") return `${label}：在 Socratopia 中打开课程 ${JSON.stringify(slug)}${practiceId ? `，练习编号 ${JSON.stringify(practiceId)}` : ""}`;
  return `[${label}](http://127.0.0.1:3000${route}?concept=${encodeURIComponent(slug)}${practiceId ? `&practice=${encodeURIComponent(practiceId)}` : ""})`;
}
function sourceLink(source: NotePreview) {
  const label = source.relative.replace(/[\[\]]/g, "");
  if ((source.vaultRoot && path.resolve(source.vaultRoot).toLowerCase() !== path.resolve(DEFAULT_VAULT).toLowerCase()) || (!source.vaultRoot && process.env.SOCRATOPIA_DESKTOP === "1")) {
    return `${label}（历史来源，未连接到当前知识库）`;
  }
  return `[${label}](${"../".repeat(OUTPUT_RELATIVE.split("/").length)}${source.relative.split("/").map(encodeURIComponent).join("/")})`;
}
function sourcesMarkdown(sources: NotePreview[]) {
  if (!sources.length) return "没有使用已确认的外部笔记快照。";
  return sources.map(source => `- ${sourceLink(source)}；用途：${labels[source.purpose]}；第 ${source.startLine}-${source.endLine} 行；已确认版本 SHA-256：${source.hash}`).join("\n");
}
async function redactSecrets(content: string) {
  const providers = process.env.SOCRATOPIA_DESKTOP === "1" ? await readDesktopProviders() : await readJsonFile<Array<{ apiKey?: string }>>(path.join(pathOrThrow("webDataDir"), "providers.json"), []);
  if (!Array.isArray(providers)) throw new Error("提供商配置损坏，无法完成导出隐私检查");
  let result = content;
  for (const provider of providers) if (typeof provider.apiKey === "string" && provider.apiKey.length >= 8) result = result.split(provider.apiKey).join("[已省略 API 密钥]");
  return result.replace(/\bsk-[a-zA-Z0-9_-]{12,}\b/g, "[已省略可能的 API 密钥]").replace(/(Authorization\s*:\s*Bearer\s+)\S+/gi, "$1[已省略密钥]");
}
function header(kind: string, id: string, slug: string, title: string) {
  return `---\nsocratopia_id: ${JSON.stringify(`${kind}:${id}`)}\nsource: Socratopia\ncourse: ${JSON.stringify(slug)}\n---\n\n# ${title}\n\n${appLink("返回课程", slug, "/course")}\n\n`;
}
export async function prepareLearningExport(kind: GeneratedDocument["kind"], id: string) {
  let document: GeneratedDocument;
  if (kind === "classroom") {
    const task = await readCompletion(id);
    const sources: NotePreview[] = [];
    for (const requestId of task.requestIds || []) {
      const use = await readJsonFile<{ conceptSlug: string; sources: NotePreview[] } | null>(path.join(pathOrThrow("webDataDir"), "note-usage", `${noteHash(requestId)}.json`), null);
      if (use?.conceptSlug === task.conceptSlug) for (const source of use.sources) if (!sources.some(s => s.id === source.id)) sources.push(source);
    }
    document = { kind, id, conceptSlug: task.conceptSlug, title: task.conceptTitle,
      content: header(kind, id, task.conceptSlug, task.conceptTitle) + `课堂整理记录：${new Date(task.createdAt).toISOString()}\n\n## 真实课堂对话\n\n${task.summary}\n\n## AI 整理（非用户原话）\n\n${task.diary || "本次日记整理未完成，不补写或推测感受。"}\n\n## 已确认笔记来源\n\n${sourcesMarkdown(sources)}\n\n## 整理状态\n\n${Object.entries(task.steps).map(([name, step]) => `- ${name}: ${step.status}${step.error ? `；${step.error}` : ""}`).join("\n")}\n\n课堂结束与萌宠经验不代表知识已掌握。\n` };
  } else if (kind === "practice") {
    const set = await readPractice(id);
    const questions = set.questions.map((question, index) => {
      const attempts = set.attempts.filter(attempt => attempt.questionId === question.id);
      return `## 第 ${index + 1} 题 · ${question.concept}\n\n${question.prompt}\n\n` + (attempts.length ? attempts.map((attempt, n) => `### 第 ${n + 1} 次作答\n\n[用户原答案]\n\n${attempt.answer}\n\n[AI 批改]\n\n${verdicts[attempt.verdict]}${attempt.disputed ? "；用户已提出异议，待确认" : ""}\n\n${attempt.feedback}\n\n依据：${attempt.evidence}\n\n提示：${attempt.usedHint ? "已使用" : "未使用"}；解析：${attempt.viewedSolution ? "作答前已查看" : "作答前未查看"}\n`).join("\n") : "尚未作答。\n") + (question.round.solutionShown ? `\n### 已查看的参考解析（可质疑）\n\n${question.answer}\n\n${question.explanation}\n` : "");
    }).join("\n");
    document = { kind, id, conceptSlug: set.conceptSlug, title: `${set.conceptTitle} · 练习记录`, content: header(kind, id, set.conceptSlug, `${set.conceptTitle} · 练习记录`) + `题目来源：${set.source.file}；材料快照 SHA-256：${noteHash(set.source.text)}\n\n${questions}\n## 已确认笔记来源\n\n${sourcesMarkdown(set.notes || [])}\n\n${appLink("继续回练", set.conceptSlug, "/quiz", id)}\n` };
  } else if (kind === "course") {
    const concept = getConcept(id);
    if (!concept) throw new NoteError("课程不存在", 404);
    const exports = (await listExports(id)).filter(item => item.kind !== "course").sort((a, b) => a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id));
    const notes = (await listNoteLinks(id)).filter(link => link.active).map(link => link.versions.at(-1)!);
    document = { kind, id, conceptSlug: id, title: `${concept.title} · 课程索引`, content: header(kind, id, id, `${concept.title} · 课程索引`) + `教材：${concept.file}\n\n## 学习入口\n\n${[["课堂", "/"], ["练习", "/quiz"], ["复习队列", "/review"], ["费曼复习", "/feynman"]].map(([label, route]) => `- ${appLink(label, id, route)}`).join("\n")}\n\n## 已导出记录\n\n${exports.length ? exports.map(item => `- [${item.title.replace(/[\[\]]/g, "")}](${encodeURIComponent(path.basename(item.relative))})`).join("\n") : "尚未导出课堂或练习记录。"}\n\n## 主动关联的原笔记\n\n${sourcesMarkdown(notes)}\n\n个人补充请保留在独立文件，再主动关联；这个输出区不是全库学习总目录。\n` };
  } else throw new NoteError("只能导出课程、课堂整理或练习，不支持私聊导出");
  document.content = await redactSecrets(document.content);
  const previewId = noteHash(JSON.stringify(document));
  await writeJsonFile(path.join(pathOrThrow("webDataDir"), "export-previews", `${previewId}.json`), document);
  return { previewId, ...document };
}
export async function readLearningExport(previewId: string) {
  if (typeof previewId !== "string" || !/^[a-f0-9]{64}$/.test(previewId)) throw new NoteError("无效导出预览编号");
  const document = await readJsonFile<GeneratedDocument | null>(path.join(pathOrThrow("webDataDir"), "export-previews", `${previewId}.json`), null);
  if (!document) throw new NoteError("导出预览不存在，请重新预览", 404);
  if (noteHash(JSON.stringify(document)) !== previewId) throw new NoteError("预览文件已变化，请重新预览", 409);
  return document;
}
export async function confirmLearningExport(previewId: string, approval?: ExportApproval) {
  const document = await readLearningExport(previewId);
  return publishGenerated(document, approval);
}
