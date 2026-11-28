// POST /api/feynman/sessions
// 创建费曼会话（无需宠物依赖）

import { NextRequest, NextResponse } from "next/server";
import { getConcept } from "@/lib/knowledge-index";
import { buildFeynmanContext } from "@/lib/pet-context-builder";
import {
  createSession,
  resolvePetIdentity,
  getSessionByRequest,
  getSession,
  latestOpenSession,
  feynmanRequestId,
  FeynmanRequestError,
  persistDialogueTurn,
} from "@/lib/feynman-session-store";
import { finalizeFeynmanReply } from "@/lib/feynman-sanitize";
import { chat, routeForFeynman } from "@/lib/llm-router";
import { randomUUID } from "crypto";
import { listEggs } from "@/lib/golden-egg-store";
import type { PetMessage } from "@/lib/types";
import { fileLock } from "@/lib/server-storage";

export async function GET(req: NextRequest) {
  try {
    if (req.nextUrl.searchParams.get("resume") === "1") return NextResponse.json({ session: await latestOpenSession(req.nextUrl.searchParams.get("lessonSlug") || undefined) });
    const id = req.nextUrl.searchParams.get("id");
    if (!id || id.length > 100) return NextResponse.json({ error: "无效会话编号" }, { status: 400 });
    const session = await getSession(id);
    return session ? NextResponse.json({ session }) : NextResponse.json({ error: "会话不存在" }, { status: 404 });
  } catch { return NextResponse.json({ error: "会话读取失败，未改动原记录" }, { status: 500 }); }
}

export async function POST(req: NextRequest) {
  try {
    const { lessonSlug, knowledgePoint, requestId: requestedId } = await req.json();
    const requestId = feynmanRequestId(requestedId);
    if (knowledgePoint !== undefined && (typeof knowledgePoint !== "string" || !knowledgePoint.trim() || knowledgePoint.length > 200)) {
      return NextResponse.json({ error: "无效复习考点" }, { status: 400 });
    }
    if (typeof lessonSlug !== "string" || !lessonSlug) {
      return NextResponse.json({ error: "缺少 lessonSlug" }, { status: 400 });
    }

    return await fileLock.run(`feynman-opening:${requestId}`, async () => {
    const previous = await getSessionByRequest(requestId);
    if (previous) {
      if (previous.lessonSlug !== lessonSlug || (previous.knowledgePoint || "") !== (knowledgePoint || "")) throw new FeynmanRequestError("重试内容与原会话不一致", 409);
      return NextResponse.json({ sessionId: previous.id, petName: previous.petName, petPersonality: previous.petPersonality, petOpeningQuestion: previous.messages[1]?.content, segments: previous.openingSegments || [], lessonTitle: previous.lessonTitle || previous.lessonSlug });
    }
    const concept = getConcept(lessonSlug);
    if (!concept) {
      return NextResponse.json({ error: "课程不存在" }, { status: 404 });
    }

    const identity = await resolvePetIdentity();

    // 加载已有金蛋作为 prompt 上下文
    const eggs = await listEggs({ lessonSlug });

    // 生成开场问题
    const ctx = await buildFeynmanContext({
      conceptSlug: lessonSlug,
      knowledgePoint,
      petName: identity.petName,
      petPersonality: identity.petPersonality,
      userMessage: "请向我提问",
      history: "",
      goldenEggs: eggs,
    });

    const openingReply = await chat(routeForFeynman(), ctx.messages, {
      purpose: "feynman",
      temperature: 0.7,
      maxTokens: 300,
    });
    const cleanOpeningReply = finalizeFeynmanReply(
      openingReply,
      `我们先从《${concept.title}》里最核心的概念开始吧，你能用自己的话说说它和你之前学过的内容有什么联系吗？`
    );

    // 持久化开场消息
    const userMsg: PetMessage = {
      id: randomUUID(),
      role: "user",
      content: "(开始会话)",
      timestamp: Date.now(),
    };
    const petMsg: PetMessage = {
      id: randomUUID(),
      role: "pet",
      content: cleanOpeningReply,
      timestamp: Date.now(),
    };

    const session = await createSession({
      lessonSlug, knowledgePoint, requestId,
      petName: identity.petName, petPersonality: identity.petPersonality,
      messages: [userMsg, petMsg], openingSegments: ctx.segments, lessonTitle: concept.title,
    });

    // 写入 markdown 日志（仅当有宠物时）
    await persistDialogueTurn({
      petName: identity.petName,
      sessionId: session.id,
      lessonSlug,
      lessonTitle: concept.title,
      userMessage: userMsg,
      petMessage: petMsg,
    });

    return NextResponse.json({
      sessionId: session.id,
      petName: identity.petName,
      petPersonality: identity.petPersonality,
      petOpeningQuestion: cleanOpeningReply,
      segments: ctx.segments,
      lessonTitle: concept.title,
    });
    });
  } catch (err) {
    console.error("POST /api/feynman/sessions failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "未知错误" },
      { status: err instanceof FeynmanRequestError ? err.status : 500 }
    );
  }
}
