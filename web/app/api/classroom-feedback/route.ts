import { NextRequest, NextResponse } from "next/server";
import { listFeedback, saveFeedback, resolveFeedback, FeedbackError } from "@/lib/classroom-feedback";
export async function GET(request: NextRequest) {
  try { return NextResponse.json({ feedback: await listFeedback(new URL(request.url).searchParams.get("concept") || undefined) }); }
  catch { return NextResponse.json({ error: "反馈读取失败" }, { status: 500 }); }
}
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "无效请求" }, { status: 400 });
  try { return NextResponse.json({ feedback: body.action === "resolve" ? await resolveFeedback(body.id) : await saveFeedback(body) }); }
  catch (error) {
    if (!(error instanceof FeedbackError)) console.error("classroom-feedback", error);
    return NextResponse.json({ error: error instanceof FeedbackError ? error.message : "反馈保存失败，原记录保留" }, { status: error instanceof FeedbackError ? error.status : 500 });
  }
}
