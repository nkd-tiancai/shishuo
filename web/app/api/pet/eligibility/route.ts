// GET /api/pet/eligibility
// 检查是否可以破壳

import { NextResponse } from "next/server";
import { checkHatchEligibility } from "@/lib/pet-store";

export async function GET() {
  try {
    const eligibility = await checkHatchEligibility();
    return NextResponse.json(eligibility);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "未知错误" },
      { status: 500 }
    );
  }
}
