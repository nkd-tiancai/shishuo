// PATCH /api/golden-eggs/[id]  — 编辑金蛋
// DELETE /api/golden-eggs/[id] — 删除金蛋
// FIX-3: content 校验

import { NextRequest, NextResponse } from "next/server";
import { updateEgg, deleteEgg, getEgg } from "@/lib/golden-egg-store";
import { grantReward, REWARD_IDS } from "@/lib/reward";
import { readPetState } from "@/lib/server-storage";
import { sanitizeEggContent } from "@/lib/validation";
import { grantRewardForExistingPet } from "@/lib/reward-policy";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();

    let trimmedContent: string;
    try {
      trimmedContent = sanitizeEggContent(body.content);
    } catch (e) {
      return NextResponse.json(
        { error: e instanceof Error ? e.message : "content 校验失败" },
        { status: 400 }
      );
    }

    const before = await getEgg(id);
    if (!before) {
      return NextResponse.json({ error: "金蛋不存在" }, { status: 404 });
    }

    const egg = await updateEgg(id, trimmedContent);
    if (!egg) {
      return NextResponse.json({ error: "更新失败" }, { status: 500 });
    }

    const pet = await readPetState();
    const reward = await grantRewardForExistingPet(
      !!pet,
      REWARD_IDS.eggFirstEdit(egg.sessionId),
      5,
      grantReward
    );

    return NextResponse.json({ egg, reward });
  } catch (err) {
    console.error("PATCH /api/golden-eggs/[id] failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "未知错误" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const success = await deleteEgg(id);
    if (!success) {
      return NextResponse.json({ error: "金蛋不存在" }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("DELETE /api/golden-eggs/[id] failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "未知错误" },
      { status: 500 }
    );
  }
}
