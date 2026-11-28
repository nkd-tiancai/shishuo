import { NextRequest, NextResponse } from "next/server";
import { learningIdentity, readLearningRecord, RecordError } from "@/lib/learning-records";
import { readTextbookChapter } from "@/lib/file-reader";
import { getConcept } from "@/lib/knowledge-index";

export async function GET(request: NextRequest) {
  try {
    const identity = learningIdentity(request.nextUrl.searchParams.get("kind") || "", request.nextUrl.searchParams.get("slug") || "");
    const concept = identity.kind === "classroom" ? getConcept(identity.slug) : null;
    const material = concept ? await readTextbookChapter(concept.file, concept.sections ?? concept.section) : "";
    return NextResponse.json({ ...await readLearningRecord(identity),
      materialWarning: concept && !material ? "教材章节未能唯一匹配，本课将按所选主题引导；暂不引用教材原文。" : "",
      materialHeading: material.split("\n").find(line => line.startsWith("#")) || "",
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: error instanceof RecordError ? error.status : 500 });
  }
}
