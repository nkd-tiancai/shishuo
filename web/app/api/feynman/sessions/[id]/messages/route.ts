// POST /api/feynman/sessions/[id]/messages

import { NextRequest, NextResponse } from "next/server";
import { getConcept } from "@/lib/knowledge-index";
import { buildFeynmanContext } from "@/lib/pet-context-builder";
import {
  getSession,
  appendMessage,
  persistDialogueTurn,
  withFeynmanSession,
  feynmanRequestId,
  FeynmanRequestError,
} from "@/lib/feynman-session-store";
import { finalizeFeynmanReply } from "@/lib/feynman-sanitize";
import { chat, routeForFeynman } from "@/lib/llm-router";
import { randomUUID } from "crypto";
import { listEggs } from "@/lib/golden-egg-store";
import type { PetMessage } from "@/lib/types";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: sessionId } = await params;
    const { content, requestId: requestedId } = await req.json();
    const requestId = feynmanRequestId(requestedId);
    if (typeof content !== "string" || !content.trim() || content.length > 20000) {
      return NextResponse.json({ error: "缺少 content" }, { status: 400 });
    }

    return await withFeynmanSession(sessionId, async () => {
    const session = await getSession(sessionId);
    if (!session) {
      return NextResponse.json({ error: "会话不存在" }, { status: 404 });
    }
    const previousIndex = session.messages.findIndex(m => m.role === "user" && m.requestId === requestId);
    if (previousIndex >= 0) {
      const user = session.messages[previousIndex], pet = session.messages[previousIndex + 1];
      if (user.content !== content) throw new FeynmanRequestError("重试内容与原发言不一致", 409);
      if (!pet || pet.role !== "pet") throw new Error("已保存的对话不完整，请保留原文件");
      return NextResponse.json({ userMessageId: user.id, petMessageId: pet.id, petReply: pet.content });
    }
    if (session.endedAt !== null) {
      return NextResponse.json({ error: "会话已结束" }, { status: 410 });
    }
    // FIX-5: 评价后锁定 — 不允许继续对话
    if (session.evalSnapshot) {
      return NextResponse.json(
        { error: "已评价，不能继续对话；请保存金蛋或结束会话" },
        { status: 409 }
      );
    }

    const concept = getConcept(session.lessonSlug);
    if (!concept) {
      return NextResponse.json({ error: "课程不存在" }, { status: 404 });
    }

    // 构建历史
    const history = session.messages
      .map((m) => `[${m.role === "pet" ? session.petName : m.role === "user" ? "用户" : "系统"}]: ${m.content}`)
      .join("\n");

    // 加载金蛋
    const eggs = await listEggs({ lessonSlug: session.lessonSlug });

    // 构建 prompt
    const ctx = await buildFeynmanContext({
      conceptSlug: session.lessonSlug,
      knowledgePoint: session.knowledgePoint,
      petName: session.petName,
      petPersonality: session.petPersonality,
      userMessage: content,
      history,
      goldenEggs: eggs,
    });

    const reply = await chat(routeForFeynman(), ctx.messages, {
      purpose: "feynman",
      temperature: 0.7,
      maxTokens: 400,
    });
    const cleanReply = finalizeFeynmanReply(
      reply,
      "你能先用自己的话把刚刚这一步讲清楚吗？"
    );

    // 持久化
    const userMsg: PetMessage = {
      id: randomUUID(),
      requestId,
      role: "user",
      content,
      timestamp: Date.now(),
    };
    const petMsg: PetMessage = {
      id: randomUUID(),
      role: "pet",
      content: cleanReply,
      timestamp: Date.now(),
    };

    await appendMessage(sessionId, userMsg, petMsg);

    // 写入 markdown 日志
    await persistDialogueTurn({
      petName: session.petName,
      sessionId,
      lessonSlug: session.lessonSlug,
      lessonTitle: concept.title,
      userMessage: userMsg,
      petMessage: petMsg,
    });

    return NextResponse.json({
      userMessageId: userMsg.id,
      petMessageId: petMsg.id,
      petReply: cleanReply,
    });
    });
  } catch (err) {
    console.error("POST /api/feynman/sessions/[id]/messages failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "未知错误" },
      { status: err instanceof FeynmanRequestError ? err.status : 500 }
    );
  }
}
