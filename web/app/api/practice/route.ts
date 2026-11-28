import { NextRequest, NextResponse } from "next/server";
import { createPractice, changePractice, listPractices, readPractice, practiceView, practiceQueue, PracticeError } from "@/lib/practice-store";
import { NoteError } from "@/lib/obsidian-store";
import { ObservationError } from "@/lib/learning-observations";

function fail(error: unknown) {
  console.error("/api/practice", error);
  const known = error instanceof PracticeError || error instanceof NoteError || error instanceof ObservationError;
  return NextResponse.json({ error: known ? error.message : "练习读取或保存失败，请保留答案并重试" }, { status: known ? error.status : 500 });
}
export async function GET(request: NextRequest) {
  try {
    const q = new URL(request.url).searchParams;
    if (q.has("queue")) return NextResponse.json({ queue: await practiceQueue() });
    if (q.has("id")) return NextResponse.json({ practice: practiceView(await readPractice(q.get("id")!)) });
    return NextResponse.json({ practices: (await listPractices(q.get("concept") || undefined)).map(practiceView) });
  } catch (error) { return fail(error); }
}
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "无效请求" }, { status: 400 });
  try {
    const practice = body.action === "create" ? await createPractice(body) : await changePractice(body.id, body);
    return NextResponse.json({ practice });
  } catch (error) { return fail(error); }
}
