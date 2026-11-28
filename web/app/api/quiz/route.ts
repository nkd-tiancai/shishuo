import { NextRequest, NextResponse } from "next/server";
import { runLegacyQuiz, readLegacyQuizzes, LegacyQuizError } from "@/lib/legacy-quiz";
function fail(error: unknown) {
  console.error("legacy-quiz", error);
  return NextResponse.json({ error: error instanceof LegacyQuizError ? error.message : "测验未完成，请保留原题和答案后重试；已有记录未修改" }, { status: error instanceof LegacyQuizError ? error.status : 500 });
}
export async function GET(request: NextRequest) {
  try { return NextResponse.json(await readLegacyQuizzes(new URL(request.url).searchParams.get("concept") || "")); }
  catch (error) { return fail(error); }
}
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body) || typeof body.conceptSlug !== "string") throw new LegacyQuizError("无效测验请求");
    return NextResponse.json(await runLegacyQuiz(body));
  } catch (error) { return fail(error); }
}
