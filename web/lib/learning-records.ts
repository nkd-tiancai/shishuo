import fs from "fs/promises";
import path from "path";
import { createHash, randomUUID } from "crypto";
import { pathOrThrow } from "./env";
import { fileLock, safeFilePart } from "./server-storage";
import { getAllConcepts, getAllPapers, getConcept, getPaper } from "./knowledge-index";
import { deduplicateLegacyTranscript, parseTranscript, renderTurn } from "./transcript-format";
import type { ChatMessage } from "./types";

export interface LearningIdentity { kind: "classroom" | "paper"; slug: string; title: string; source: string; section: string }
export class RecordError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export function learningIdentity(kind: string, slug: string): LearningIdentity {
  if (kind === "classroom") {
    const matches = getAllConcepts().filter(c => c.slug === slug);
    if (matches.length !== 1) throw new RecordError("课程不存在或标识重复，请重新选择课程", 404);
    const concept = getConcept(slug)!;
    return { kind, slug, title: concept.title, source: concept.file, section: concept.sections?.join(" + ") || concept.section || "" };
  }
  if (kind === "paper") {
    const paper = getPaper(slug);
    if (!paper) throw new RecordError("论文不存在，请重新选择论文", 404);
    return { kind, slug, title: `论文-${paper.title}`, source: paper.title, section: "" };
  }
  throw new RecordError("无效的学习类型");
}

function recordId(identity: LearningIdentity) {
  return createHash("sha256").update(`${identity.kind}:${identity.slug}`).digest("hex").slice(0, 24);
}

async function readIfPresent(file: string) {
  try { return await fs.readFile(file, "utf8"); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return ""; throw error; }
}

async function locateRecord(identity: LearningIdentity) {
  const dir = path.join(pathOrThrow("teacherDir"), "课堂记录");
  const id = recordId(identity);
  const title = safeFilePart(identity.title);
  const names = [...getAllConcepts().map(c => c.title), ...getAllPapers().map(p => `论文-${p.title}`)];
  const collision = names.filter(n => safeFilePart(n) === title).length > 1;
  let files: string[] = [];
  try { files = await fs.readdir(dir); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  for (const name of files.filter(n => n.endsWith(".md"))) {
    const content = await readIfPresent(path.join(dir, name));
    if (content.includes(`<!-- socratopia-course:${id} -->`)) return { file: path.join(dir, name), content };
  }
  const filename = `${title}${collision ? `--${id.slice(0, 8)}` : ""}.md`;
  const file = path.join(dir, filename);
  const content = await readIfPresent(file);
  if (/<!-- socratopia-course:/.test(content)) throw new RecordError("课堂记录归属不一致，已停止写入", 409);
  return { file, content };
}

async function atomicWrite(file: string, content: string) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp.${process.pid}.${randomUUID()}`;
  try { await fs.writeFile(temp, content, "utf8"); await fs.rename(temp, file); }
  finally { await fs.unlink(temp).catch(() => {}); }
}

// A filesystem lock also prevents two local dev ports writing the same course at once.
async function withRecordLock<T>(identity: LearningIdentity, task: () => Promise<T>): Promise<T> {
  const lock = path.join(pathOrThrow("webDataDir"), "transcript-locks", `${recordId(identity)}.lock`);
  return fileLock.run(lock, async () => {
    await fs.mkdir(path.dirname(lock), { recursive: true });
    let handle;
    try { handle = await fs.open(lock, "wx"); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      // An interrupted dev process must not permanently lock a personal course.
      const owner = Number(await readIfPresent(lock));
      let alive = true;
      if (Number.isInteger(owner) && owner > 0) {
        try { process.kill(owner, 0); }
        catch (error) { if ((error as NodeJS.ErrnoException).code === "ESRCH") alive = false; }
      }
      if (alive) throw new RecordError("此课程正在另一服务中保存，请稍后重试", 409);
      // Recheck ownership under an exclusive recovery guard shared by all contenders.
      let guard;
      try { guard = await fs.open(`${lock}.recovery`, "wx"); }
      catch { throw new RecordError("课堂正在恢复，请稍后重试", 409); }
      try {
        if (Number(await readIfPresent(lock)) !== owner) throw new RecordError("课堂正在恢复，请稍后重试", 409);
        await fs.unlink(lock);
        handle = await fs.open(lock, "wx");
      } finally { await guard.close(); await fs.unlink(`${lock}.recovery`); }
    }
    try { await handle.writeFile(String(process.pid)); return await task(); }
    finally { await handle.close(); await fs.unlink(lock); }
  });
}

export async function readLearningRecord(identity: LearningIdentity) {
  const { file, content } = await locateRecord(identity);
  const clean = deduplicateLegacyTranscript(content).content;
  return {
    identity,
    file: `teacher/课堂记录/${path.basename(file)}`,
    exists: !!content,
    messages: parseTranscript(clean),
    requestIds: [...content.matchAll(/<!-- socratopia-turn:([a-zA-Z0-9-]+) -->/g)].map(m => m[1]),
    excerpt: clean.length > 10000 ? `（最近课堂记录）\n${clean.slice(-10000)}` : clean,
  };
}

export async function recordLearningTurn(
  identity: LearningIdentity, requestId: string, message: string,
  generate: (history: ChatMessage[]) => Promise<ChatMessage[]>,
) {
  if (!/^[a-zA-Z0-9-]{8,100}$/.test(requestId)) throw new RecordError("缺少有效的本轮请求标识");
  if (typeof message !== "string" || !message.trim() || message.length > 40000) throw new RecordError("请输入有效消息（不超过 40000 字符）");
  return withRecordLock(identity, async () => {
    const { file, content } = await locateRecord(identity);
    const marker = `<!-- socratopia-turn:${requestId} -->`;
    const existingAt = content.indexOf(marker);
    if (existingAt >= 0) {
      const lastTurn = parseTranscript(content.slice(existingAt).split(/\n(?=## \d{4}-\d)/)[0]);
      if (lastTurn[0]?.role !== "user" || lastTurn[0]?.content !== message.trim()) throw new RecordError("重试内容与原请求不一致", 409);
      return { ...await readLearningRecord(identity), lastTurn, replayed: true };
    }
    const history = parseTranscript(deduplicateLegacyTranscript(content).content);
    const timestamp = Date.now();
    const response = await generate(history);
    if (!response.length || response.some(m => !m.content.trim())) throw new RecordError("导师没有返回有效内容，请重试", 502);
    const lastTurn = [{ role: "user", content: message.trim(), timestamp }, ...response];
    const owner = `<!-- socratopia-course:${recordId(identity)} -->`;
    const prefix = content || `# ${identity.title}\n`;
    if (await readIfPresent(file) !== content) throw new RecordError("生成期间课堂文件发生变化，已保留文件，请刷新后重试", 409);
    await atomicWrite(file, prefix + (prefix.includes(owner) ? "" : `\n${owner}\n`) + renderTurn(requestId, lastTurn));
    return { ...await readLearningRecord(identity), lastTurn, replayed: false };
  });
}

export async function repairLearningRecords() {
  const dir = path.join(pathOrThrow("teacherDir"), "课堂记录");
  const report: Array<{ file: string; removed: number; backup: string }> = [];
  const files = await fs.readdir(dir);
  for (const name of files.filter(n => n.endsWith(".md"))) {
    const file = path.join(dir, name);
    const content = await fs.readFile(file, "utf8");
    const result = deduplicateLegacyTranscript(content);
    if (!result.removed) continue;
    const backup = path.join(dir, "archive", "before-dedup-20260907", name);
    await fs.mkdir(path.dirname(backup), { recursive: true });
    await fs.copyFile(file, backup, 1);
    await atomicWrite(file, result.content);
    report.push({ file: name, removed: result.removed, backup });
  }
  return report;
}
