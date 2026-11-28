import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { buildClassroomContext } from "@/lib/context-builder";
import { chat, routeForClassroom, chatWithProvider, testProviderConnection } from "@/lib/llm-router";
import { getProfessorForConcept, getConcept } from "@/lib/knowledge-index";
import { PATHS } from "@/lib/env";
import { learningIdentity, recordLearningTurn, RecordError } from "@/lib/learning-records";
import { parseDialogue, formatHistory } from "@/lib/dialogue";
import { recordNoteUse, noteSourceContext, NoteError } from "@/lib/obsidian-store";
import { observeSavedTurn } from "@/lib/learning-observations";
import { getRoster } from "@/lib/desktop-characters";
import { buildDesktopContext } from "@/lib/desktop-context";
import { parseCharacterDialogue } from "@/lib/character-dialogue";

function sanitizeInput(s: string): string {
  return s.replace(/```+/g, "「").replace(/`{3,}/g, "」").replace(/^#+\s*/gm, "");
}

async function getCharacterNames(): Promise<string[]> {
  try {
    const charsDir = path.join(process.env.ELECTRON_DATA_DIR || process.env.CONTENT_ROOT || "", "web", "data", "characters");
    const files = await fs.readdir(charsDir);
    const names: string[] = [];
    for (const f of files) {
      if (!f.endsWith(".json")) continue;
      const content = await fs.readFile(path.join(charsDir, f), "utf-8");
      const char = JSON.parse(content);
      if (char.name) names.push(char.name);
    }
    return names.length > 0 ? names : ["同学甲", "同学乙"];
  } catch {
    return ["同学甲", "同学乙"];
  }
}

async function getSavedProviders(): Promise<Array<{name?: string; baseURL: string; apiKey: string; model: string; role: string}>> {
  if (process.env.SOCRATOPIA_DESKTOP === "1") return [];
  try {
    const file = PATHS.webDataDir ? path.join(PATHS.webDataDir, "providers.json") : "";
    if (!file || !await fs.access(file).then(() => true).catch(() => false)) return [];
    const raw = await fs.readFile(file, "utf-8");
    return JSON.parse(raw) as Array<{name?: string; baseURL: string; apiKey: string; model: string; role: string}>;
  } catch {
    return [];
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const {
      conceptSlug,
      message,
      history = "",
      action,
      requestId,
    } = body as {
      conceptSlug: string;
      message: string;
      history?: string;
      action?: "teach" | "end-class";
      requestId: string;
    };

    if (!conceptSlug) {
      return NextResponse.json({ error: "Missing conceptSlug" }, { status: 400 });
    }
    if (!message && action !== "end-class") {
      return NextResponse.json({ error: "Missing message" }, { status: 400 });
    }

    const cleanMessage = typeof message === "string" ? message : "";

    const concept = getConcept(conceptSlug);
    if (!concept) {
      return NextResponse.json(
        { error: `Unknown concept: ${conceptSlug}` },
        { status: 400 }
      );
    }

    if (action === "end-class") {
      return NextResponse.json({
        reply: "今天的课结束了。请告诉我：1) 今天学到了什么？ 2) 心情如何？这些会记录到你的 progress.md 和 diary.md。",
        action: "collect-summary",
      });
    }

    const professor = getProfessorForConcept(conceptSlug);
    const identity = learningIdentity("classroom", conceptSlug);
    const charNames = await getCharacterNames();
    function containsWholeWord(text: string, word: string): boolean {
      return new RegExp(`\\b${word}\\b`).test(text);
    }
    const calledStudent = charNames.find((n) => cleanMessage.includes(n));
    const noteSources = await recordNoteUse(conceptSlug, requestId, body.notes || []);
    let teacherId: string | undefined;
    const saved = await recordLearningTurn(identity, requestId, cleanMessage, async (storedMessages) => {
    if (process.env.SOCRATOPIA_DESKTOP === "1") {
      const roster = await getRoster(`classroom:${conceptSlug}`);
      teacherId = roster[0].id;
      const context = await buildDesktopContext(roster, cleanMessage, formatHistory(storedMessages), conceptSlug);
      if (noteSources.length) context.messages[0].content += noteSourceContext(noteSources);
      const reply = await chat(routeForClassroom(), context.messages, { purpose: "classroom", temperature: 0.65, maxTokens: 4096 });
      return parseCharacterDialogue(reply, roster);
    }
    const context = await buildClassroomContext(conceptSlug, cleanMessage, formatHistory(storedMessages), calledStudent);
    if (noteSources.length) context.messages[0].content += noteSourceContext(noteSources);
    const providers = await getSavedProviders();
    const minimaxProvider = providers.find(
      (p) => (p.role === "classroom" || p.role === "default") && /minimax/i.test(`${p.name || ""} ${p.baseURL} ${p.model}`)
    );

    let reply: string;
    if (minimaxProvider?.apiKey) {
      reply = await chatWithProvider(minimaxProvider, context.messages, {
        temperature: 0.65,
        maxTokens: 4096,
      });
    } else {
      reply = await chat(routeForClassroom(), context.messages, {
        purpose: "classroom",
        temperature: 0.65,
        maxTokens: 4096,
      });
    }

    return parseDialogue(reply, professor);
    });
    let warning = "";
    try { if (!saved.replayed) await observeSavedTurn(conceptSlug, requestId, saved, teacherId); }
    catch (error) { console.error("classroom-observation", error); warning = "课堂对话已保存，但本轮复习提示未保存。"; }
    return NextResponse.json({ ...saved, professor, warning, reply: saved.lastTurn.slice(1).map(m => `**${m.role}**: ${m.content}`).join("\n\n") });
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : String(error);
    console.error("/api/chat error:", errMsg, error);
    return NextResponse.json(
      { error: errMsg },
      { status: error instanceof RecordError || error instanceof NoteError ? error.status : 500 }
    );
  }
}
