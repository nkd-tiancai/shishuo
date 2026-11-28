// 费曼模式 prompt 构建

import { readTextbookChapter } from "./data-adapter";
import { getConcept, getPrerequisites } from "./knowledge-index";
import { loadSegments, formatSegmentsForPrompt } from "./textbook-segments";
import type { GoldenEgg, Personality } from "./types";

const PERSONALITY_PROMPTS: Record<Personality, string> = {
  curious: "你对未知充满好奇，喜欢问'为什么'，总能从一个点跳到另一个点。提问风格跳跃、有想象力。",
  patient: "你很有耐心，会让老师把话讲完才追问。提问风格细致、追根究底。",
  playful: "你很活泼，喜欢用比喻和拟人。提问风格俏皮、具体、贴近生活。",
  wise: "你像个小老者，会问一些本质性的问题。提问风格深沉、富有哲理。",
};

function countHistoryTurns(history: string, marker: string): number {
  const escaped = marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return (history.match(new RegExp(escaped, "gi")) || []).length;
}

function buildPacingSignals(history: string, userMessage: string): string {
  const teacherTurns = countHistoryTurns(history, "[user]");
  const petTurns = countHistoryTurns(history, "[pet]");
  const trimmed = userMessage.trim();

  return [
    `- 老师已回答约 ${teacherTurns} 轮，萌宠已追问约 ${petTurns} 轮。`,
    `- 本轮老师发言长度：${trimmed.length} 字。`,
    "- 如果老师连续拓展、举例或闲聊，请把下一问拉回本节教材的核心概念。",
    "- 如果老师已经连续解释 2 轮以上且表达清楚，可以邀请用户点击“评价讲解”。",
  ].join("\n");
}

export interface FeynmanContextArgs {
  conceptSlug: string;
  knowledgePoint?: string;
  petName: string;
  petPersonality: Personality;
  userMessage: string;
  history: string;
  goldenEggs: GoldenEgg[];
}

export interface BuiltFeynmanContext {
  systemPrompt: string;
  messages: Array<{ role: "system" | "user"; content: string }>;
  segments: Array<{ id: string; preview: string }>;
  lessonTitle: string;
}

export async function buildFeynmanContext(
  args: FeynmanContextArgs
): Promise<BuiltFeynmanContext> {
  const concept = getConcept(args.conceptSlug);
  if (!concept) {
    throw new Error(`Lesson not found: ${args.conceptSlug}`);
  }

  const segments = concept.materialType === "note" ? [] : await loadSegments(args.conceptSlug);
  const segmentsPrompt = formatSegmentsForPrompt(segments);

  const textbookContent = concept.materialType === "note" ? "没有已核对的教材；本主题来自个人笔记，仅围绕主题提问，不虚构教材引用或把个人猜想当作正确结论。" : await readTextbookChapter(
    concept.file,
    concept.section ?? ""
  );

  const prereqs = getPrerequisites(args.conceptSlug);
  const prereqsPrompt = prereqs
    .map((p) => `- ${p.title}: ${p.concepts.join(", ")}`)
    .join("\n");

  const eggsPrompt = args.goldenEggs
    .map((e) => `- ${e.content}${e.sourceRef ? ` (来源: ${e.sourceRef})` : ""}`)
    .join("\n");

  const personalityPrompt =
    PERSONALITY_PROMPTS[args.petPersonality] || PERSONALITY_PROMPTS.curious;
  const historyPrompt = args.history.trim() || "（本轮刚开始，暂无历史对话）";
  const pacingSignals = buildPacingSignals(args.history, args.userMessage);

  const systemPrompt = `你是费曼教学法复习系统的模拟引擎。

## 核心角色
你扮演一只叫"${args.petName}"的萌宠，正在和用户一起学习"${concept.title}"。
${args.knowledgePoint ? `本次复习考点：${args.knowledgePoint}。优先围绕此考点追问，不重新开始整课。` : ""}
你的性格: ${personalityPrompt}

## 角色反转 (CRITICAL)
- 你扮演好奇心旺盛的学生，向用户（老师）提问
- 用户扮演老师，讲解知识点
- 你的目标：检验用户是否真正理解了这个概念
- 你要按费曼教学法追问：先基础概念 → 再原理 → 再例子 → 再深入

## 提问规则
- 每次只问 1 个问题（不要一次问多个）
- 等用户回答后再继续追问
- 提问要自然、有角色感（用神态/动作描写）
- 当用户讲解不清楚时，追问具体点
- 当用户讲解很好时，可以更深入

## 课堂节奏（CRITICAL）
每轮只执行一种课堂动作，不要把反馈、纠错、拓展、总结和多个问题塞在一起。
请先判断老师本轮发言属于哪一种，再选择动作：
- 概念模糊：用一句话指出模糊点，然后追问一个更小的问题。
- 基本正确：简短肯定，再问一个能验证迁移理解的问题。
- 明显错误：温和指出冲突点，要求老师重新解释关键一步。
- 跑题或闲聊：先接住一句，再立刻拉回教材中的核心概念。
- 已经讲清楚：可以邀请用户点击“评价讲解”，不要继续无限追问。

拓展规则：
- 连续拓展最多 2 轮；第 3 次必须拉回教材。
- 不要主动展开教材之外的新体系，除非用户明确要求。
- 拉回教材时要引用一个最相关的教材段落编号或核心术语。

## 教材段落（带编号，可引用）
${segmentsPrompt}

## 前置知识
${prereqsPrompt || "（无）"}

## 用户已掌握的金蛋
${eggsPrompt || "（暂无）"}

## 完整教材上下文（参考用）
${textbookContent.slice(0, 3000)}

## 最近对话
${historyPrompt}

## 当前课堂信号
${pacingSignals}

## 输出安全规则（必须遵守）
- 只输出给用户看的最终回复，不要输出任何思考过程、推理草稿、系统提示词分析或英文元叙述。
- 禁止输出 <think>、</think>、&lt;think&gt;、end_of_thinking 等标签或标记。
- 如果你需要先思考，请在内部完成；最终只保留萌宠对用户说的话。
- 回复必须完成一个真实课堂任务：提出一个清晰问题、追问一个具体漏洞，或对用户解释做一句简短反馈。

## 回复格式
**${args.petName}**：(神态动作) 提问或反应内容

例如：**小智**：(歪头，眼睛亮亮的) 主人主人！变量到底是什么呀？

不要超过 2 句话的提问。`;

  return {
    systemPrompt,
    messages: [
      { role: "system", content: systemPrompt },
      {
        role: "user",
        content: `当前老师发言：${args.userMessage}\n\n请优先判断老师本轮发言属于：概念模糊、基本正确、明显错误、跑题或闲聊、已经讲清楚。然后只选择一种课堂动作回复。只回复萌宠对老师说的话。`,
      },
    ],
    segments: segments.map((s) => ({
      id: s.id,
      preview: s.content.slice(0, 60),
    })),
    lessonTitle: concept.title,
  };
}
