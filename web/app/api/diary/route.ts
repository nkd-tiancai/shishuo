import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { pathOrThrow } from "@/lib/env";

export async function DELETE(request: NextRequest) {
  try {
    // Accept date from JSON body OR query param
    let date: string | null = null;
    try {
      const body = await request.json();
      date = body.date || null;
    } catch {}
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      date = new URL(request.url).searchParams.get("date");
    }

    if (!date) {
      return NextResponse.json({ error: "Missing date parameter" }, { status: 400 });
    }

    const teacherDir = pathOrThrow("teacherDir");
    const diaryPath = path.join(teacherDir, "diary.md");

    let content = "";
    try {
      content = await fs.readFile(diaryPath, "utf-8");
    } catch {
      return NextResponse.json({ error: "Diary not found" }, { status: 404 });
    }

    // Find the entry — date in file uses YYYY/MM/DD or YYYY-MM-DD, normalize both
    const lines = content.split("\n");
    // Build regex that matches both formats for the given date
    // date input is YYYY-MM-DD, file may use YYYY/MM/DD
    const [y, m, d] = date.split("-"); // YYYY, MM, DD
    const dateRe = new RegExp(`^## ${y}[/\\-]${m}[/\\-]${d}`);
    const entryStart = lines.findIndex((l) => dateRe.test(l.trim()));
    if (entryStart === -1) {
      return NextResponse.json({ error: "Entry not found" }, { status: 404 });
    }

    // Find the next ## header (next entry start) or end of file
    let entryEnd = lines.length;
    for (let i = entryStart + 1; i < lines.length; i++) {
      if (/^## \d{4}[-/]\d{2}[-/]\d{2}/.test(lines[i].trim())) {
        entryEnd = i;
        break;
      }
    }

    // Remove the entry lines (entryStart through entryEnd-1)
    const remaining = lines.filter((_, idx) => idx < entryStart || idx >= entryEnd);
    await fs.copyFile(diaryPath, diaryPath + `.before-delete-${Date.now()}.bak`);
    const temporary = diaryPath + `.tmp.${Date.now()}`;
    await fs.writeFile(temporary, remaining.join("\n").trim() + "\n", "utf-8");
    await fs.rename(temporary, diaryPath);

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("/api/diary DELETE error:", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

export async function GET(_request: NextRequest) {
  try {
    const teacherDir = pathOrThrow("teacherDir");
    const diaryPath = path.join(teacherDir, "diary.md");

    let content = "";
    try {
      content = await fs.readFile(diaryPath, "utf-8");
    } catch {
      return NextResponse.json({ entries: [] });
    }

    const entries: Array<{ date: string; content: string }> = [];
    // Date format can be YYYY-MM-DD or YYYY/MM/DD
    const sections = content.split(/\n(?=## \d{4}[-/]\d{2}[-/]\d{2})/);

    for (const section of sections) {
      const headerMatch = section.match(/^## (\d{4})[-/](\d{2})[-/](\d{2})/);
      if (headerMatch) {
        // Normalize to YYYY-MM-DD
        const date = `${headerMatch[1]}-${headerMatch[2]}-${headerMatch[3]}`;
        const body = section.replace(/^## \d{4}[-/]\d{2}[-/]\d{2}.*\n/, "").trim();
        if (body) {
          entries.push({ date, content: body });
        }
      }
    }

    return NextResponse.json({ entries: entries.reverse() });
  } catch (error) {
    console.error("/api/diary error:", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
