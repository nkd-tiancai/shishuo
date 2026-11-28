import path from "path";
import fs from "fs/promises";
import { randomUUID, createHash } from "crypto";
import { PATHS, pathOrThrow } from "./env";
import { readJsonFile, writeJsonFile, atomicWriteJson, fileLock } from "./server-storage";
import { findImportSections, selectedImportText, type ImportPreview } from "./import-preview";

type Info = { title: string; concepts: string[]; professor: string; difficulty: number };
type Result = { ok: boolean; filename: string; slug: string; kbName: string; extracted: Info; warning: string };
interface StagedImport extends ImportPreview { selectionHash?: string; info?: Info; warning?: string; result?: Result }
export class ImportError extends Error { constructor(message: string, public status = 400) { super(message); } }
const stagedFile = (id: string) => { if (typeof id !== "string" || !/^[a-f0-9-]{36}$/.test(id)) throw new ImportError("无效预览编号"); return path.join(pathOrThrow("webDataDir"), "import-previews", `${id}.json`); };
export async function readImportPreview(id: string): Promise<StagedImport> {
  const preview = await readJsonFile<StagedImport | null>(stagedFile(id), null);
  if (!preview) throw new ImportError("预览不存在，请重新选择文件", 404);
  if (typeof preview.content !== "string" || !Array.isArray(preview.sections)) throw new Error("预览记录损坏");
  return preview;
}
export async function stageImport(filename: string, kbName: string, content: string, pdf = false, note?: ImportPreview["note"]): Promise<ImportPreview> {
  const index = JSON.parse(await fs.readFile(PATHS.knowledgeIndex, "utf8"));
  if (!Object.hasOwn(index.knowledgeBases, kbName)) throw new ImportError("请选择现有知识库");
  if (!content.trim()) throw new ImportError("未提取到正文。扫描 PDF 请先转换为可读 Markdown。", 422);
  if (content.length > 2_000_000) throw new ImportError("提取正文超过 200 万字符，请分章导入", 413);
  const warnings = pdf ? ["PDF 公式、上下标与阅读顺序可能提取不完整，请核对下方实际授课正文；扫描件不支持 OCR。"] : [];
  if (/\.epub$/i.test(filename)) warnings.push('EPUB 已按书内阅读顺序提取正文；图片、复杂公式与排版可能缺失，请确认授课文本。');
  if (content.includes("\ufffd") || content.includes("\0")) warnings.push("正文包含无法解码的字符，请检查编码或重新转换。");
  const sections = note ? [] : findImportSections(content);
  if (!sections.length) warnings.push("未识别出 Markdown 章节标题，可以选择全文，也可以取消并整理标题后重试。");
  if (note) { warnings.length = 0; warnings.push(`来源：${note.relative}；这是已确认的个人笔记片段，不是已核验教材。只建立一个学习主题，不自动拆分课程，也不自动发送给模型。`); }
  const preview: ImportPreview = { id: randomUUID(), filename, kbName, content, sections, warnings, createdAt: Date.now(), note };
  await writeJsonFile(stagedFile(preview.id), preview);
  return preview;
}
export async function commitImport(id: string, sections: string[], extract: (text: string) => Promise<Info>): Promise<Result> {
  return fileLock.run(stagedFile(id), async () => {
    const preview = await readImportPreview(id);
    let content: string;
    try { content = selectedImportText(preview, sections); } catch (error) { throw new ImportError((error as Error).message); }
    const selectionHash = createHash("sha256").update(content).digest("hex");
    if (preview.selectionHash && preview.selectionHash !== selectionHash) throw new ImportError("该预览已确认其他正文，请重新上传后选择", 409);
    if (preview.result) return preview.result;
    preview.selectionHash = selectionHash;
    if (!preview.info) {
      const fallback = { title: content.match(/^#+\s+(.+)$/m)?.[1]?.slice(0, 80) || path.parse(preview.filename).name, concepts: [] as string[], professor: "助教", difficulty: 2 };
      try { const info = await extract(content); preview.info = { ...info, title: info.title || fallback.title }; }
      catch { preview.info = fallback; preview.warning = "正文已导入，自动关键词提取失败，暂用正文标题。"; }
      if (process.env.SOCRATOPIA_DESKTOP === "1") preview.info.professor = "课堂自选";
      await writeJsonFile(stagedFile(id), preview);
    }
    const info = preview.info;
    const slug = path.parse(preview.filename).name.replace(/[^a-zA-Z0-9一-鿿_-]/g, "-").toLowerCase();
    if (!slug || ["__proto__", "constructor", "prototype"].includes(slug)) throw new ImportError("请使用不同文件名");
    const sourceFile = /\.(pdf|epub)$/i.test(preview.filename) ? preview.filename + ".md" : preview.filename;
    const result: Result = { ok: true, filename: sourceFile, slug, kbName: preview.kbName, extracted: info, warning: preview.warning || "" };
    return fileLock.run(PATHS.knowledgeIndex, async () => {
      const index = JSON.parse(await fs.readFile(PATHS.knowledgeIndex, "utf8"));
      if (!Object.hasOwn(index.knowledgeBases, preview.kbName)) throw new ImportError("知识库已变化，请重新选择", 409);
      const kb = index.knowledgeBases[preview.kbName];
      if (kb.concepts[slug]?.importId === id) { preview.result = result; await writeJsonFile(stagedFile(id), preview); return result; }
      const bases = Object.values(index.knowledgeBases) as Array<{ concepts: Record<string, unknown> }>;
      if (bases.some(base => Object.hasOwn(base.concepts, slug)) || index.papers?.some((paper: {slug: string}) => paper.slug === slug)) throw new ImportError("同名课程已存在，不会覆盖旧教材。请重命名后导入。", 409);
      await fs.mkdir(pathOrThrow("markdownDir"), { recursive: true });
      const dest = path.join(pathOrThrow("markdownDir"), sourceFile);
      const storedContent = preview.note ? `# ${info.title}\n\n本主题由独立笔记创建，没有提供已核验教材。原笔记只读，课堂使用前须另行确认已关联的片段，不得把笔记或个人猜想当成教材结论。\n` : content;
      try { await fs.writeFile(dest, storedContent, { encoding: "utf8", flag: "wx" }); }
      catch (error) { if ((error as NodeJS.ErrnoException).code === "EEXIST") throw new ImportError("同名文件已存在，未覆盖，请重命名。", 409); throw error; }
      try {
        kb.concepts[slug] = { slug, title: info.title, file: sourceFile, concepts: info.concepts, prerequisites: [], professor: info.professor, difficulty: info.difficulty, importId: id, ...(preview.note ? { materialType: "note", noteSource: preview.note } : {}) };
        kb.order = [...(kb.order || []), slug];
        if (!preview.note) index.papers = [...(index.papers || []), { slug, title: info.title, sourceFile, author: process.env.SOCRATOPIA_DESKTOP === "1" ? "用户导入" : "自用文档", year: new Date().getFullYear(), topics: info.concepts, linkedKB: preview.kbName, linkedChapterTitle: info.title }];
        await atomicWriteJson(PATHS.knowledgeIndex, index);
      } catch (error) { await fs.unlink(dest); throw error; }
      preview.result = result;
      await writeJsonFile(stagedFile(id), preview);
      return result;
    });
  });
}
