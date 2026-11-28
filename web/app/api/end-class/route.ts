import { NextRequest, NextResponse } from "next/server";
import { completeClass, readCompletion, CompletionError } from "@/lib/class-completion";

function fail(error: unknown) {
  console.error("/api/end-class", error);
  return NextResponse.json({ error: error instanceof CompletionError ? error.message : "整理状态保存失败，请重试；已完成部分会保留" }, { status: error instanceof CompletionError ? error.status : 500 });
}
export async function GET(request: NextRequest) {
  try { return NextResponse.json(await readCompletion(new URL(request.url).searchParams.get("completionId") || "")); }
  catch (error) { return fail(error); }
}
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body.conceptSlug !== "string" || (body.completionId !== undefined && typeof body.completionId !== "string") || (body.generateFlashcards !== undefined && typeof body.generateFlashcards !== "boolean")) return NextResponse.json({ error: "无效请求" }, { status: 400 });
  try {
    const task = await completeClass(body);
    const warnings = Object.values(task.steps).flatMap(step => step.error ? [step.error] : []);
    return NextResponse.json({ ...task, ok: true, complete: !warnings.length, warnings });
  } catch (error) { return fail(error); }
}
