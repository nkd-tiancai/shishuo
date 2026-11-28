import { NextRequest, NextResponse } from "next/server";
import { prepareLearningExport, confirmLearningExport, readLearningExport } from "@/lib/learning-export";
import { NoteError, vaultConfig } from "@/lib/obsidian-store";
export async function GET(request: NextRequest) {
  try {
    const previewId = request.nextUrl.searchParams.get("previewId") || "";
    const document = await readLearningExport(previewId);
    return new NextResponse(document.content, { headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="${document.kind}-${previewId.slice(0, 16)}.md"`,
      "Cache-Control": "no-store",
    } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof NoteError ? error.message : "下载未完成，请重新预览" }, { status: error instanceof NoteError ? error.status : 500 });
  }
}
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new NoteError("无效导出请求");
    if (body.action === "preview") {
      const { enabled, root, output } = await vaultConfig();
      return NextResponse.json({ preview: await prepareLearningExport(body.kind, body.id), destination: { enabled, root, output } });
    }
    if (body.action === "confirm") return NextResponse.json({ result: await confirmLearningExport(body.previewId, body.approval) });
    throw new NoteError("未知导出操作");
  } catch (error) {
    console.error("notes/export", error);
    return NextResponse.json({ error: error instanceof NoteError ? error.message : "笔记导出未完成；学习记录仍保留，可独立重试。" }, { status: error instanceof NoteError ? error.status : 500 });
  }
}
