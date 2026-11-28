import { NextRequest, NextResponse } from "next/server";
import { getPapersBySlug } from "@/lib/paper-memory-api";

export async function GET(request: NextRequest) {
  const paperSlug = request.nextUrl.searchParams.get("paperSlug") || "";
  const info = await getPapersBySlug(paperSlug);
  return NextResponse.json(info);
}
