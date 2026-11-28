// GET /api/pet
// 返回萌宠状态 + 派生字段（level/growthStage/进度）

import { NextResponse } from "next/server";
import { getPet } from "@/lib/pet-store";
import { computeLevel, computeGrowthStage, levelProgress } from "@/lib/pet-derivations";
import { listEggs } from "@/lib/golden-egg-store";

export async function GET() {
  try {
    const pet = await getPet();
    if (!pet) {
      return NextResponse.json({ pet: null });
    }
    const eggs = await listEggs();
    const progress = levelProgress(pet.experience);
    return NextResponse.json({
      pet,
      derived: {
        level: computeLevel(pet.experience),
        growthStage: computeGrowthStage(computeLevel(pet.experience)),
        progress,
        eggCount: eggs.length,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "未知错误" },
      { status: 500 }
    );
  }
}
