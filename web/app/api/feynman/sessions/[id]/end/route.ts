// POST /api/feynman/sessions/[id]/end
// FIX-2: 强制奖励条件 — 必须已评价 + 最少 2 句用户讲解

import { NextRequest, NextResponse } from "next/server";
import { getSession, endSession, withFeynmanSession } from "@/lib/feynman-session-store";
import { getEggBySessionId } from "@/lib/golden-egg-store";
import { grantReward, REWARD_IDS } from "@/lib/reward";
import { computeLevel } from "@/lib/pet-derivations";
import { readPetState } from "@/lib/server-storage";

import { getFeynmanUserMessages, MIN_FEYNMAN_USER_TURNS } from "@/lib/feynman-policy";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: sessionId } = await params;
    return await withFeynmanSession(sessionId, async () => {
    const session = await getSession(sessionId);
    if (!session) {
      return NextResponse.json({ error: "会话不存在" }, { status: 404 });
    }

    // 验证奖励条件
    const userTurns = getFeynmanUserMessages(session.messages);
    if (userTurns.length < MIN_FEYNMAN_USER_TURNS) {
      return NextResponse.json(
        {
          error: `讲解次数不足（${userTurns.length}/${MIN_FEYNMAN_USER_TURNS}），无法结束`,
          reason: "insufficient-turns",
        },
        { status: 400 }
      );
    }
    if (!session.evalSnapshot) {
      return NextResponse.json(
        {
          error: "请先评价讲解再结束",
          reason: "not-evaluated",
        },
        { status: 400 }
      );
    }

    // 标记结束
    if (session.endedAt === null) {
      await endSession(sessionId);
    }

    // 已领养才发放奖励
    const pet = await readPetState();
    let reward: any = { awarded: false, reason: "no-pet" };
    if (pet) {
      reward = await grantReward(
        REWARD_IDS.sessionComplete(sessionId),
        20
      );
    }

    // 检查本会话是否已生成金蛋
    const egg = await getEggBySessionId(sessionId);

    return NextResponse.json({
      expGained: reward.awarded ? 20 : 0,
      newExp: reward.newExp ?? pet?.experience ?? 0,
      newLevel: pet ? computeLevel(reward.newExp ?? pet.experience) : 0,
      leveledUp: reward.leveledUp ?? false,
      eggCreated: !!egg,
      evolution: reward.evolution ?? null,
    });
    });
  } catch (err) {
    console.error("POST /api/feynman/sessions/[id]/end failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "未知错误" },
      { status: 500 }
    );
  }
}
