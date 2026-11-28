import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { pathOrThrow } from "@/lib/env";
import { safeFilePart, fileLock } from "@/lib/server-storage";
import { createHash } from "crypto";

function today(): string {
  return new Date().toISOString().slice(0, 10);
}
function now(): string {
  return new Date().toLocaleString("zh-CN", { hour12: false });
}

async function appendOnce(file: string, entry: string, messages: unknown) {
  const marker = `<!-- socratopia-backup:${createHash("sha256").update(JSON.stringify(messages)).digest("hex")} -->`;
  await fileLock.run(file, async () => {
    const content = await fs.readFile(file, "utf8").catch(error => { if (error.code === "ENOENT") return ""; throw error; });
    if (!content.includes(marker)) await fs.appendFile(file, `${marker}\n${entry}`, "utf8");
  });
}


export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const {
      type,
      conceptTitle,
      messages,
      targetCharacter,
      chatMode,
    } = body as {
      type: "classroom" | "groupchat" | "private";
      conceptTitle?: string;
      messages: Array<{ role: string; content: string; timestamp: number }>;
      targetCharacter?: string;
      chatMode?: "normal" | "explicit";
    };

    if (!Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ ok: false, error: "No messages" }, { status: 400 });
    }
    if (messages.some(m => !m || typeof m.role !== "string" || typeof m.content !== "string" || !Number.isFinite(m.timestamp))) {
      return NextResponse.json({ error: "Invalid message" }, { status: 400 });
    }
    if (!["classroom", "groupchat", "private"].includes(type)) {
      return NextResponse.json({ ok: false, error: "Invalid type" }, { status: 400 });
    }

    const date = today();
    const time = now();
    const transcript = messages
      .map((m) => `**[${m.role}]** (${time})\n${m.content}\n`)
      .join("\n");

    if (type === "classroom") {
      return NextResponse.json({ ok: false, error: "课堂已改为服务器逐轮保存，请刷新页面后继续" }, { status: 409 });
    }

    if (type === "groupchat") {
      const entry = `\n## ${date} ${time} — Web群聊\n\n${transcript}\n`;
      await appendOnce(
        path.join(pathOrThrow("teacherDir"), "wechat_group.md"),
        entry,
        messages
      );
      return NextResponse.json({ ok: true, file: "teacher/wechat_group.md" });
    }

    if (type === "private" && targetCharacter) {
      const suffix = chatMode === "explicit" ? "(2)" : "";
      const filename = `private_${safeFilePart(targetCharacter)}${suffix}.md`;
      const filepath = path.join(pathOrThrow("teacherDir"), filename);
      const entry = `\n## ${date} ${time}\n\n${transcript}\n`;
      await appendOnce(filepath, entry, messages);
      return NextResponse.json({ ok: true, file: `teacher/${filename}` });
    }

    return NextResponse.json({ ok: false, error: "Invalid type" }, { status: 400 });
  } catch (error) {
    console.error("/api/backup error:", error);
    return NextResponse.json(
      { error: "Backup failed" },
      { status: 500 }
    );
  }
}
