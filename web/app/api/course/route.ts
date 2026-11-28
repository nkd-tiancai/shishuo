import { NextRequest, NextResponse } from "next/server";
import { getConcept } from "@/lib/knowledge-index";
import { readTextbookChapter } from "@/lib/file-reader";
import { listCompletions } from "@/lib/class-completion";
import { listPractices, practiceQueue } from "@/lib/practice-store";
import { listNoteLinks } from "@/lib/obsidian-store";
import { listExports } from "@/lib/obsidian-export";
export async function GET(request: NextRequest) {
  try {
    const slug = new URL(request.url).searchParams.get("concept") || "", concept = getConcept(slug);
    if (!concept) return NextResponse.json({ error: "课程不存在" }, { status: 404 });
    const material = await readTextbookChapter(concept.file, concept.sections ?? concept.section);
    const completions = await listCompletions(slug), practices = await listPractices(slug), queue = (await practiceQueue()).filter(item => item.conceptSlug === slug);
    const notes = (await listNoteLinks(slug)).map(link => ({ id: link.id, relative: link.relative, active: link.active, purpose: link.purpose }));
    return NextResponse.json({ concept, material: material.slice(0, 24000), materialTruncated: material.length > 24000, completions, practices: practices.map(set => ({ id: set.id, count: set.count, createdAt: set.createdAt, attempts: set.attempts.length })), queueCount: queue.length, notes, exports: await listExports(slug) });
  } catch (error) { console.error("course", error); return NextResponse.json({ error: "课程资料读取失败，已有记录未修改" }, { status: 500 }); }
}
