// POST /api/pet/hatch
// 破壳领养萌宠

import { NextRequest, NextResponse } from "next/server";
import { hatchPet, checkHatchEligibility, PetHatchError } from "@/lib/pet-store";
import { computeLevel, computeGrowthStage, levelProgress } from "@/lib/pet-derivations";
import type { Species, Personality } from "@/lib/types";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "请求体必须是 JSON 对象" }, { status: 400 });
    }
    const { name, species, personality } = body;
    if (typeof name !== "string" || !name.trim() || name.trim().length > 20) {
      return NextResponse.json({ error: "名字需要 1-20 字符" }, { status: 400 });
    }

    const eligibility = await checkHatchEligibility();
    if (!eligibility.canHatch) {
      if (eligibility.reason === "already-hatched") {
        return NextResponse.json(
          { error: "已经领养过宠物了" },
          { status: 409 }
        );
      }
      return NextResponse.json(
        {
          error: `还需完成 ${3 - eligibility.learnedCount} 节课才能解锁萌宠`,
          eligibility,
        },
        { status: 403 }
      );
    }

    if (species !== "dragon") {
      return NextResponse.json(
        { error: `暂不支持物种: ${species}` },
        { status: 400 }
      );
    }
    if (!["curious", "patient", "playful", "wise"].includes(personality)) {
      return NextResponse.json({ error: "无效性格" }, { status: 400 });
    }

    const pet = await hatchPet({
      name: name.trim(),
      species: species as Species,
      personality: personality as Personality,
    });

    return NextResponse.json({
      pet,
      derived: {
        level: computeLevel(pet.experience),
        growthStage: computeGrowthStage(computeLevel(pet.experience)),
        progress: levelProgress(pet.experience),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "未知错误" },
      { status: err instanceof PetHatchError ? err.status : 500 }
    );
  }
}
