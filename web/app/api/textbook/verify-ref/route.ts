// POST /api/textbook/verify-ref
// 验证教材引用编号，返回原文

import { NextRequest, NextResponse } from "next/server";
import { verifyRef } from "@/lib/textbook-segments";

export async function POST(req: NextRequest) {
  try {
    const { lessonSlug, ref } = await req.json();
    if (!lessonSlug || !ref) {
      return NextResponse.json(
        { error: "缺少 lessonSlug 或 ref" },
        { status: 400 }
      );
    }
    const result = await verifyRef(lessonSlug, ref);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "未知错误" },
      { status: 500 }
    );
  }
}
