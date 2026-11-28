import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { buildGroupChatContext } from "@/lib/context-builder";
import { chat, chatWithProvider, routeForGroupChat, routeForPrivateExplicit } from "@/lib/llm-router";
import path from "path";
import { pathOrThrow } from "@/lib/env";
import { readJsonFile } from "@/lib/server-storage";
import { formatHistory } from "@/lib/dialogue";
import { ConversationError, readConversation, saveConversationTurn } from "@/lib/conversation-store";
import type { ConversationScene } from "@/lib/conversation-store";
import { buildDesktopContext } from "@/lib/desktop-context";

function failure(error: unknown) {
  console.error("/api/chat/group", error);
  return NextResponse.json({ error: error instanceof ConversationError ? error.message : "对话生成或保存失败，请保留草稿并重试" }, { status: error instanceof ConversationError ? error.status : 500 });
}
export async function GET(request: NextRequest) {
  try {
    const q = new URL(request.url).searchParams;
    return NextResponse.json(await readConversation({ mode: q.get("mode") || "group", targetCharacter: q.get("targetCharacter") || "", chatMode: q.get("chatMode") || "normal" } as ConversationScene));
  } catch (error) { return failure(error); }
}
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body.message !== "string" || !body.message.trim() || (body.history !== undefined && typeof body.history !== "string")) return NextResponse.json({ error: "请输入有效消息" }, { status: 400 });
  try {
    const { mode = "group", targetCharacter = "", chatMode = "normal" } = body;
    const llmType = mode === "private" && chatMode === "explicit" ? routeForPrivateExplicit() : routeForGroupChat();
    const result = await saveConversationTurn({ mode, targetCharacter, chatMode, message: body.message, requestId: body.requestId ?? randomUUID() }, async (history, roster) => {
      if (roster) {
        const context = await buildDesktopContext(roster, body.message, formatHistory(history), undefined, mode === "private");
        return chat(llmType, context.messages, { purpose: mode === "private" ? "private" : "groupchat", temperature: 0.8, maxTokens: 2048 });
      }
      const context = await buildGroupChatContext(body.message, formatHistory(history), mode, targetCharacter, chatMode);
      if (process.env.SOCRATOPIA_DESKTOP === "1") {
        return chat(llmType, context.messages, { purpose: mode === "private" ? "private" : "groupchat", temperature: chatMode === "explicit" ? 1 : 0.8, maxTokens: 2048 });
      }
      const providers = await readJsonFile<Array<{ role: string; baseURL: string; apiKey: string; model: string }>>(path.join(pathOrThrow("webDataDir"), "providers.json"), []);
      const provider = providers.find(p => p.role === "groupchat") || providers.find(p => p.role === "default");
      const options = { temperature: chatMode === "explicit" ? 1 : 0.8, maxTokens: 2048 };
      return provider?.apiKey ? chatWithProvider(provider, context.messages, options) : chat(llmType, context.messages, options);
    });
    return NextResponse.json({ ...result, reply: result.lastTurn.slice(1).map(m => `[${m.role}]: ${m.content}`).join("\n\n"), model: llmType, mode });
  } catch (error) { return failure(error); }
}
