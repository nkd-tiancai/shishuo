import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { pathOrThrow } from "@/lib/env";

export async function GET() {
  try {
    const dir = path.join(pathOrThrow("teacherDir"), "flashcards");
    let files: string[];
    try { files = await fs.readdir(dir); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return NextResponse.json({ cards: [], warnings: [] }); throw error; }
    const cards: Array<{ question: string; answer: string; concept?: string; conceptSlug?: string; conceptTitle?: string; completionId?: string }> = [];
    const warnings: string[] = [];
    for (const file of files.filter(name => name.endsWith(".json")).sort()) {
      try {
        const data = JSON.parse(await fs.readFile(path.join(dir, file), "utf8"));
        const source = Array.isArray(data) ? data : data.flashcards;
        if (!Array.isArray(source)) throw new Error("Invalid cards");
        for (const card of source) {
          if (typeof card?.question !== "string" || !card.question.trim() || typeof card?.answer !== "string" || !card.answer.trim()) throw new Error("Invalid card");
        }
        cards.push(...source.map(card => ({ question: card.question, answer: card.answer, concept: typeof card.concept === "string" ? card.concept : undefined, conceptSlug: data.conceptSlug || card.conceptSlug, conceptTitle: data.conceptTitle || card.conceptTitle, completionId: data.completionId })));
      } catch (error) { console.error("/api/flashcards", file, error); warnings.push(`${file} 读取失败，原文件未修改`); }
    }
    return NextResponse.json({ cards, warnings });
  } catch (error) {
    console.error("/api/flashcards", error);
    return NextResponse.json({ error: "闪卡目录读取失败，请检查存储后重试" }, { status: 500 });
  }
}
