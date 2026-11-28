import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { stageImport, readImportPreview, commitImport, ImportError } from "@/lib/import-store";
import { chat } from "@/lib/llm-router";
import { pathOrThrow } from "@/lib/env";
import { extractEpub } from '@/lib/epub-import';

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

async function extractWithRetry(filePath: string, attempt = 1): Promise<string> {
  const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const data = new Uint8Array(await fs.readFile(filePath));
  const doc = await pdfjsLib.getDocument({ data }).promise;

  try {
    const pages: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const text = content.items.map((item) => ("str" in item ? item.str : "")).join(" ");
      pages.push(text);
    }
    return pages.join("\n\n");
  } finally {
    doc.destroy();
  }
}

async function extractPDFText(filePath: string): Promise<string> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await extractWithRetry(filePath, attempt);
    } catch (e) {
      if (attempt === 3) throw e;
      await new Promise((r) => setTimeout(r, Math.pow(2, attempt) * 1000));
    }
  }
  throw new Error("PDF extraction failed");
}

async function extractConceptsFromText(text: string): Promise<{
  title: string;
  concepts: string[];
  professor: string;
  difficulty: number;
}> {
  const desktop = process.env.SOCRATOPIA_DESKTOP === "1";
  const prompt = `你是一个知识库索引专家。从以下论文/教材文本中提取结构化信息。

输出严格 JSON 格式，无任何其他文字：
{
  "title": "论文/章节标题（中文，50字以内）",
  "concepts": ["核心关键词1","核心关键词2","核心关键词3","核心关键词4","核心关键词5"],
  "professor": "${desktop ? "课堂自选" : "主讲教师（数学/统计视角）或 助教（ML/概率/深度学习视角）"}",
  "difficulty": 1-5整数（1=入门级概念，5=前沿/高难度）
}

规则：
- difficulty: 1=入门基础概念，2=基础但需理解，3=中等难度，4=进阶，5=前沿/复杂
- professor: ${desktop ? "固定为课堂自选；实际老师由用户在课堂名单选择，不生成角色名字" : '论文涉及数学公式/统计理论选"主讲教师"，涉及机器学习/概率/深度学习/大模型选"助教"'}
- concepts: 从文本中提取5-10个核心技术概念/方法/模型的关键词
- 只输出 JSON

文本内容：
${text.slice(0, 8000)}`;

  const reply = await chat("minimax", [{ role: "user", content: prompt }], {
    temperature: 0.2,
    maxTokens: 1024,
  });

  const jsonMatch = reply.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error("索引结果不是有效 JSON");

  try {
    const parsed = JSON.parse(jsonMatch[0]);
    if (typeof parsed.title !== "string" || !Array.isArray(parsed.concepts) || parsed.concepts.some((value: unknown) => typeof value !== "string")) throw new Error("索引字段格式错误");
    return {
      title: parsed.title.slice(0, 80),
      concepts: Array.isArray(parsed.concepts) ? parsed.concepts.slice(0, 10) : [],
      professor: desktop ? "课堂自选" : parsed.professor === "主讲教师" ? "主讲教师" : "助教",
      difficulty: Math.min(5, Math.max(1, parseInt(parsed.difficulty) || 2)),
    };
  } catch {
    throw new Error("索引生成失败，将使用原标题");
  }
}

export async function GET(request: NextRequest) {
  try { return NextResponse.json(await readImportPreview(request.nextUrl.searchParams.get("id") || "")); }
  catch (error) { return NextResponse.json({ error: error instanceof ImportError ? error.message : "读取预览失败" }, { status: error instanceof ImportError ? error.status : 500 }); }
}

export async function POST(request: NextRequest) {
  let temporary = "";
  try {
    if (request.headers.get("content-type")?.includes("application/json")) {
      const body = await request.json();
      if (!body || typeof body !== "object") throw new ImportError("无效确认请求");
      if ((await readImportPreview(body.id)).note) throw new ImportError("请从笔记连接页面确认学习主题");
      return NextResponse.json(await commitImport(body.id, body.sections, extractConceptsFromText));
    }
    const form = await request.formData();
    const file = form.get("file");
    const kbName = String(form.get("kbName") || "").trim();
    if (!(file instanceof File) || !file.size || file.size > MAX_UPLOAD_BYTES) throw new ImportError("请选择非空文件，最大 20MB");
    const filename = path.basename(file.name);
    if (!/\.(md|txt|pdf|epub)$/i.test(filename) || /[<>:"|?*]/.test(filename)) throw new ImportError("只支持 Markdown、文本、PDF 或 EPUB");
    const buffer = Buffer.from(await file.arrayBuffer());
    let content = buffer.toString("utf8");
    const isPDF = /\.pdf$/i.test(filename);
    if (isPDF) {
      const dir = path.join(pathOrThrow("webDataDir"), "import-previews");
      await fs.mkdir(dir, { recursive: true });
      temporary = path.join(dir, `.extract-${randomUUID()}.tmp`);
      await fs.writeFile(temporary, buffer, { flag: "wx" });
      content = await extractPDFText(temporary);
    }
    if (/\.epub$/i.test(filename)) {
      try { content = await extractEpub(buffer); } catch (error) { throw new ImportError(error instanceof Error ? error.message : 'EPUB 提取失败'); }
    }
    const preview = await stageImport(filename, kbName, content, isPDF);
    return NextResponse.json(preview);
  } catch (error) {
    console.error("/api/library/upload", error);
    return NextResponse.json({ error: error instanceof ImportError ? error.message : "导入未完成，可使用原预览重试；原有教材未被覆盖。" }, { status: error instanceof ImportError ? error.status : 500 });
  } finally {
    if (temporary) await fs.unlink(temporary).catch(() => {});
  }
}
