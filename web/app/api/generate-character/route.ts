import { NextRequest, NextResponse } from "next/server";
import { chat } from "@/lib/llm-router";

export async function POST(request: NextRequest) {
  const { prompt } = await request.json();
  if (!prompt) return NextResponse.json({ error: "Missing prompt" }, { status: 400 });
  try {
    const result = await chat("minimax", [{ role: "user", content: prompt }], { temperature: 0.8, maxTokens: 1024 });
    return NextResponse.json({ result });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Generate failed" }, { status: 500 });
  }
}
