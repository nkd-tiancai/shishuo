// 宠物对话 markdown 存储
// 路径: 辅导/teacher/pet-对话-{petName}.md
// 风格: 与现有 主讲教师.md / 同学甲.md 一致

import { readMarkdownFile, appendToMarkdownFile } from "./file-reader";
import { safeFilePart } from "./server-storage";
import type { PetMessage, EvalEvidence, GoldenEggDraft } from "./types";

function dialogueFile(petName: string): string {
  return `teacher/pet-对话-${safeFilePart(petName)}.md`;
}

function formatTimestamp(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatDate(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 文件头部：创建宠物对话日志时使用 */
function buildHeader(args: {
  petName: string;
  species: string;
  personality: string;
  hatchedAt: number;
}): string {
  return `# 萌宠对话日志 - ${args.petName}

> 物种: ${args.species} | 性格: ${args.personality} | 破壳: ${formatTimestamp(args.hatchedAt)}

---
`;
}

function formatMessage(msg: PetMessage, petName: string): string {
  const role = msg.role === "pet" ? petName : msg.role === "user" ? "[用户]" : "[系统]";
  return `**${role}**: ${msg.content}`;
}

function formatEvalLine(evalSnapshot: EvalEvidence, draft?: GoldenEggDraft): string {
  const lines: string[] = [];
  lines.push("");
  lines.push(`(评价: clarity=${evalSnapshot.clarity.score.toFixed(2)} ${evalSnapshot.clarity.evidence.slice(0, 30)}... | completeness=${evalSnapshot.completeness.score.toFixed(2)} | depth=${evalSnapshot.depth.score.toFixed(2)})`);
  lines.push(`  证据: ${evalSnapshot.clarity.evidence}`);
  lines.push(`  缺失: ${evalSnapshot.clarity.missing}`);
  if (draft) {
    if (draft.sourceRef) {
      lines.push(`(金蛋草案: "${draft.content}" 引用=${draft.sourceRef})`);
    } else {
      lines.push(`(金蛋草案: "${draft.content}" 引用=未指定)`);
    }
  }
  return lines.join("\n");
}

/** 追加一条对话回合（一问一答） */
export async function appendDialogueTurn(args: {
  petName: string;
  lessonSlug: string;
  lessonTitle: string;
  userMessage: PetMessage;
  petMessage: PetMessage;
  evalSnapshot?: EvalEvidence;
  goldenEggDraft?: GoldenEggDraft;
}): Promise<void> {
  const file = dialogueFile(args.petName);
  const ts = args.userMessage.timestamp;

  const section = [
    "",
    `## ${formatDate(ts)} | 课程: ${args.lessonTitle}`,
    "",
    formatMessage(args.userMessage, args.petName),
    "",
    formatMessage(args.petMessage, args.petName),
  ];

  if (args.evalSnapshot) {
    section.push(formatEvalLine(args.evalSnapshot, args.goldenEggDraft));
  }

  const block = section.join("\n") + "\n\n---\n";
  await appendToMarkdownFile(file, block);
}

/** 创建对话日志文件（仅在首次创建宠物时调用） */
export async function createDialogueLog(args: {
  petName: string;
  species: string;
  personality: string;
  hatchedAt: number;
}): Promise<void> {
  const file = dialogueFile(args.petName);
  const existing = await readMarkdownFile(file);
  if (existing) return;  // 已有，不重复创建
  // appendToMarkdownFile 之前必须先写一次
  const { writeFile } = await import("fs/promises");
  const { join } = await import("path");
  const { pathOrThrow } = await import("./env");
  const fullPath = join(pathOrThrow("tutoringRoot"), file);
  const header = buildHeader(args);
  await writeFile(fullPath, header, "utf-8");
}
