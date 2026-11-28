// POST /api/feynman/sessions/[id]/evaluate
// 评价用户讲解，生成金蛋草稿（不写入金蛋库）

import { NextRequest, NextResponse } from "next/server";
import { getSession, saveEvalSnapshot, withFeynmanSession } from "@/lib/feynman-session-store";
import { evaluateAndExtract, FeynmanEvaluationError } from "@/lib/egg-extractor";
import { getFeynmanUserMessages, MIN_FEYNMAN_USER_TURNS } from "@/lib/feynman-policy";
import { getConcept } from "@/lib/knowledge-index";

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
    if (session.evalSnapshot) {
      // 已评价过，幂等返回
      return NextResponse.json({
        eval: session.evalSnapshot,
        goldenEggDraft: session.goldenEggDraft,
      });
    }

    const concept = getConcept(session.lessonSlug);
    if (!concept) {
      return NextResponse.json({ error: "课程不存在" }, { status: 404 });
    }

    // 拼接所有用户讲解
    const userTurns = getFeynmanUserMessages(session.messages);
    if (userTurns.length < MIN_FEYNMAN_USER_TURNS) {
      return NextResponse.json(
        {
          error: `请先完成至少 ${MIN_FEYNMAN_USER_TURNS} 次有效讲解（${userTurns.length}/${MIN_FEYNMAN_USER_TURNS}）`,
          reason: "insufficient-turns",
        },
        { status: 400 }
      );
    }
    const userMessages = userTurns.map((m) => m.content.trim()).join("\n\n");

    if (userMessages.length < 5) {
      return NextResponse.json(
        { error: "讲解内容太少，请先和萌宠多聊几轮" },
        { status: 400 }
      );
    }

    const result = await evaluateAndExtract(session.lessonSlug, userMessages, session.knowledgePoint);

    // 写入 session 的 evalSnapshot 和 goldenEggDraft
    await saveEvalSnapshot(sessionId, result.eval, result.draft);

    return NextResponse.json({
      eval: result.eval,
      goldenEggDraft: result.draft,
    });
    });
  } catch (err) {
    if (err instanceof FeynmanEvaluationError) {
      return NextResponse.json(
        { error: err.message, retryable: true },
        { status: 502 }
      );
    }
    console.error("POST /api/feynman/sessions/[id]/evaluate failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "未知错误" },
      { status: 500 }
    );
  }
}
