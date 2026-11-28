import { appendToMarkdownFile, readMarkdownFile } from "./file-reader";
import { pathOrThrow } from "@/lib/env";
import fs from "fs/promises";
import { createHash } from "crypto";
import { replaceLatestDiaryGain } from "./diary-utils";

// ── 写入互斥锁 ──

let writeLock: Promise<void> = Promise.resolve();

function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const prev = writeLock;
  let release: () => void;
  writeLock = new Promise<void>((resolve) => { release = resolve; });
  return prev.then(() => fn().finally(() => release!()));
}

/** 原子写入：先写临时文件，再 rename */
async function atomicWrite(filePath: string, content: string): Promise<void> {
  const tmp = filePath + ".tmp." + Date.now();
  await fs.writeFile(tmp, content, "utf-8");
  await fs.rename(tmp, filePath);
}

function todayDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function saveProgress(
  date: string,
  content: string,
  professor: string,
  evaluation: string
): Promise<void> {
  const progressEntry = `\n| ${date} | ${content} | ✅ 完成 |\n`;
  const notesEntry = `
- ${professor}评价：${evaluation}
`;
  await appendToMarkdownFile("teacher/progress.md", progressEntry + notesEntry);
}

export async function saveDiary(
  date: string,
  content: string,
  mood: string
): Promise<void> {
  const entry = `
---

## ${date} - Web 课堂

### 课堂收获
${content}

### 心情
${mood}
`;
  await appendToMarkdownFile("teacher/diary.md", entry);
}

// Update the most recent diary entry with LLM-generated richer diary content.
// Reads the current diary, finds today's entry by date, and replaces the
// "### 课堂收获" section with the LLM-generated content.
export async function updateDiaryEntry(newContent: string): Promise<boolean> {
  return withLock(async () => {
    const teacherDir = pathOrThrow("teacherDir");
    const diaryPath = `${teacherDir}/diary.md`;
    try {
      const raw = await readMarkdownFile("teacher/diary.md");
      const today = todayDate();
      const updated = replaceLatestDiaryGain(raw, today, newContent);
      if (updated === null) {
        // No today's entry found — append a new section at the end
        const newSection = `\n\n## ${today} - LLM 生成日记\n\n${newContent.trim()}\n`;
        await fs.appendFile(diaryPath, newSection, "utf-8");
        return true;
      }
      await atomicWrite(diaryPath, updated);
      return true;
    } catch (e) {
      console.warn("updateDiaryEntry failed:", e);
      return false;
    }
  });
}

export async function saveGroupChat(messages: string): Promise<void> {
  const entry = `

## ${todayDate()} - Web 群聊

${messages}
`;
  await appendToMarkdownFile("teacher/wechat_group.md", entry);
}

export async function updateCharacterState(
  characterFile: string,
  newState: string
): Promise<void> {
  const block = `
## Web-自动状态 (${todayDate()})
${newState}
`;
  await appendToMarkdownFile(characterFile, block);
}

export async function saveBookNotes(notes: string): Promise<void> {
  const entry = `

## ${todayDate()} - Web 改进建议
${notes}
`;
  await appendToMarkdownFile("teacher/book_revision_notes.md", entry);
}

// handleClassEnd: saves progress + diary, returns { progress: bool, diary: bool }
export async function handleClassEnd(
  conceptSlug: string,
  conceptTitle: string,
  summary: string,
  professor: string,
  evaluation: string,
  diaryContent: string,
  mood: string
): Promise<{ progress: boolean; diary: boolean }> {
  return withLock(async () => {
  const marker = `<!-- socratopia-completion:${createHash("sha256").update(conceptSlug + "\n" + summary).digest("hex")} -->`;
  const results = { progress: false, diary: false };
  const date = todayDate();
  try {
    // Progress: show title (human-readable), slug in parens
    if (!(await readMarkdownFile("teacher/progress.md")).includes(marker)) await saveProgress(
      date,
      `${conceptTitle}（${conceptSlug}）— ${summary.slice(0, 100)}`,
      professor,
      evaluation + "\n" + marker
    );
    results.progress = true;
  } catch (e) {
    console.error("saveProgress failed:", e);
  }
  try {
    if (!(await readMarkdownFile("teacher/diary.md")).includes(marker)) await saveDiary(date, `${marker}\n\n${conceptTitle}\n\n${diaryContent}`, mood);
    results.diary = true;
  } catch (e) {
    console.error("saveDiary failed:", e);
  }
  if (!results.progress || !results.diary) {
    throw new Error("课堂整理未全部保存，请重试；已保存部分不会重复写入");
  }
  return results;
  });
}
