import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { PATHS } from "@/lib/env";

export async function GET() {
  try {
    const raw = await fs.readFile(PATHS.knowledgeIndex, "utf-8");
    const knowledgeData = JSON.parse(raw);
    if (!knowledgeData || !knowledgeData.knowledgeBases || typeof knowledgeData.knowledgeBases !== "object" || Array.isArray(knowledgeData.knowledgeBases)) throw new Error("Invalid knowledge index");
    const kbs: Record<string, unknown> = {};
    for (const [key, kb] of Object.entries(knowledgeData.knowledgeBases || {})) {
      const k = kb as { label: string; description: string; concepts: Record<string, unknown>; order: string[] };
      kbs[key] = {
        label: k.label,
        description: k.description,
        concepts: Object.values(k.concepts || {}),
        order: k.order || [],
      };
    }

    return NextResponse.json({
      knowledgeBases: kbs,
      kbOrder: knowledgeData.kbOrder || Object.keys(kbs),
      papers: knowledgeData.papers || [],
    });
  } catch (error) {
    console.error("library", error);
    return NextResponse.json({ error: "知识库索引读取失败，请检查存储；原有课程未被删除。" }, { status: 500 });
  }
}
