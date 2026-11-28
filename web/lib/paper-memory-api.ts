import fs from "fs/promises";
import { PATHS } from "@/lib/env";
import { resolveClassroomMemory } from "@/lib/classroom-memory";

export async function getPapersBySlug(paperSlug: string) {
  try {
    const raw = await fs.readFile(PATHS.knowledgeIndex, "utf-8");
    const data = JSON.parse(raw);
    const papers = Array.isArray(data.papers) ? data.papers : [];
    const paper = papers.find((p: Record<string, unknown>) => p.slug === paperSlug);
    if (!paper) {
      return { ok: false, error: "Paper not found" };
    }

    const memory = await resolveClassroomMemory(String(paper.title || ""), paperSlug);
    return {
      ok: true,
      paperSlug,
      paperTitle: String(paper.title || ""),
      classroomMemoryFile: memory.fileName,
      classroomMemoryExcerpt: memory.excerpt,
    };
  } catch {
    return { ok: false, error: "Failed to load paper memory" };
  }
}
