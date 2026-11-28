// POST /api/golden-eggs
// 客户端只传 sessionId + content；sourceRef 由服务端验证
// FIX-3: content 必须是字符串 + trim + 长度限制

import { NextRequest, NextResponse } from "next/server";
import { createEgg, getEggBySessionId } from "@/lib/golden-egg-store";
import { getSession } from "@/lib/feynman-session-store";
import { grantReward, REWARD_IDS } from "@/lib/reward";
import { readPetState } from "@/lib/server-storage";
import { sanitizeEggContent, isNonEmptyString } from "@/lib/validation";
import { grantRewardForExistingPet } from "@/lib/reward-policy";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { sessionId, content } = body;

    if (!isNonEmptyString(sessionId)) {
      return NextResponse.json({ error: "缺少 sessionId" }, { status: 400 });
    }

    let trimmedContent: string;
    try {
      trimmedContent = sanitizeEggContent(content);
    } catch (e) {
      return NextResponse.json(
        { error: e instanceof Error ? e.message : "content 校验失败" },
        { status: 400 }
      );
    }

    const session = await getSession(sessionId);
    if (!session) {
      return NextResponse.json({ error: "会话不存在" }, { status: 404 });
    }
    if (!session.evalSnapshot || !session.goldenEggDraft) {
      return NextResponse.json(
        { error: "会话未评价，请先调用评价接口" },
        { status: 400 }
      );
    }

    const existing = await getEggBySessionId(sessionId);
    const egg = existing ?? await createEgg({
        sessionId,
        lessonSlug: session.lessonSlug,
        content: trimmedContent,
        draft: session.goldenEggDraft,
        evalSnapshot: session.evalSnapshot,
      });

    const pet = await readPetState();
    const reward = await grantRewardForExistingPet(
      !!pet,
      REWARD_IDS.eggCreated(sessionId),
      10,
      grantReward
    );

    return NextResponse.json({ egg, reward, deduplicated: !!existing });
  } catch (err) {
    console.error("POST /api/golden-eggs failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "未知错误" },
      { status: 500 }
    );
  }
}
