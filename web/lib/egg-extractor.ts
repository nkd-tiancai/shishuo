// LLM 评价 + 金蛋提取

import { chat, routeForFeynman } from "./llm-router";
import {
  loadSegments,
  formatSegmentsForPrompt,
} from "./textbook-segments";
import { getConcept } from "./knowledge-index";
import type { EvalDimension, EvalEvidence, GoldenEggDraft } from "./types";

export interface EvaluationResult {
  eval: EvalEvidence;
  draft: GoldenEggDraft;
}

const EVAL_PROMPT = `你是苏格拉底教学系统的评价引擎。

## 任务
对用户关于"{{LESSON_TITLE}}"的讲解进行三维评价，并提炼出知识金蛋。

## 教材段落（带编号，可引用）
{{SEGMENTS}}

## 用户讲解
"""
{{USER_EXPLANATION}}
"""

## 评价维度（每项必须返回 score/evidence/missing）

### clarity 清晰度
- 讲解是否用简单直白的语言？
- 是否有模糊不清或自相矛盾的地方？
- score: 0.0-1.0
- evidence: 从用户讲解中直接引用 1 句作为证据
- missing: 用户没讲清楚的关键点

### completeness 完整度
- 是否覆盖了这个概念的核心要素？
- 是否有重要前提条件被遗漏？
- score: 0.0-1.0
- evidence: 直接引用证据
- missing: 用户遗漏的重要知识点

### depth 深度
- 是否触及原理和本质？
- 是否有表面化、循环论证？
- score: 0.0-1.0
- evidence: 直接引用证据
- missing: 可以进一步挖掘的点

## 金蛋提取
从用户讲解中提炼一个核心知识点：
- 长度：不超过 50 字
- 格式: "概念: 简洁定义"
- 标注引用: "概念: 简洁定义 (来源: pN)"
- 如果讲解太模糊或没有可提炼的，content 设为 "讲解过于模糊，建议重新整理"

## 输出 (严格 JSON)
{
  "clarity": { "score": 0.85, "evidence": "...", "missing": "..." },
  "completeness": { "score": 0.70, "evidence": "...", "missing": "..." },
  "depth": { "score": 0.60, "evidence": "...", "missing": "..." },
  "goldenEggContent": "概念: 简洁定义 (来源: p3)",
  "sourceRef": "p3"
}

不要返回 JSON 外的任何内容，不要用 markdown 包裹。`;

function extractJson(text: string): unknown {
  // 尝试从 ```json ... ``` 包裹中提取
  const codeBlock = text.match(/```(?:json)?\s*([\s\S]+?)\s*```/);
  if (codeBlock) {
    return JSON.parse(codeBlock[1]);
  }
  // 尝试从第一个 { 到最后一个 } 提取
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first >= 0 && last > first) {
    return JSON.parse(text.slice(first, last + 1));
  }
  throw new Error("No JSON found in LLM response");
}

export class FeynmanEvaluationError extends Error {
  constructor() {
    super("评价服务返回了无效结果，请重试；你的讲解已保留");
    this.name = "FeynmanEvaluationError";
  }
}

function parseDimension(value: unknown): EvalDimension {
  if (typeof value !== "object" || value === null) {
    throw new FeynmanEvaluationError();
  }
  const dimension = value as Record<string, unknown>;
  if (typeof dimension.score !== "number" ||
      !Number.isFinite(dimension.score) ||
      dimension.score < 0 || dimension.score > 1 ||
      typeof dimension.evidence !== "string" ||
      typeof dimension.missing !== "string") {
    throw new FeynmanEvaluationError();
  }
  return {
    score: dimension.score,
    evidence: dimension.evidence,
    missing: dimension.missing,
  };
}

export async function evaluateAndExtract(
  lessonSlug: string,
  userExplanation: string,
  knowledgePoint?: string
): Promise<EvaluationResult> {
  const concept = getConcept(lessonSlug);
  if (!concept) throw new Error(`Lesson not found: ${lessonSlug}`);

  const segments = concept.materialType === "note" ? [] : await loadSegments(lessonSlug);
  const segmentsPrompt = formatSegmentsForPrompt(segments);

  const prompt = EVAL_PROMPT
    .replace("{{LESSON_TITLE}}", concept.title)
    .replace("{{SEGMENTS}}", segmentsPrompt)
    .replace("{{USER_EXPLANATION}}", userExplanation)
    + (knowledgePoint ? `\n仅评价本次考点：${knowledgePoint}。不按整门课程覆盖率扣分，不将本考点评价当作整课掌握。` : "")
    + (concept.materialType === "note" ? "\n本主题来自个人笔记，没有已核对教材。仅评价已发生的讲解，不把个人猜想判为定论；引用 sourceRef 必须为 null。" : "");

  const raw = await chat(routeForFeynman(), [
    { role: "user", content: prompt },
  ], { purpose: "feynman", temperature: 0.3, maxTokens: 800 });

  let parsed: any;
  try {
    parsed = extractJson(raw);
  } catch {
    throw new FeynmanEvaluationError();
  }

  const evalResult: EvalEvidence = {
    clarity: parseDimension(parsed?.clarity),
    completeness: parseDimension(parsed?.completeness),
    depth: parseDimension(parsed?.depth),
    overall: 0,
  };
  evalResult.overall =
    (evalResult.clarity.score +
      evalResult.completeness.score +
      evalResult.depth.score) /
    3;

  // 验证 sourceRef 格式
  let sourceRef: string | null = null;
  if (typeof parsed?.sourceRef === "string") {
    const ref = parsed.sourceRef.trim();
    if (/^p\d+$/.test(ref) && segments.some((s) => s.id === ref)) {
      sourceRef = ref;
    }
  }

  const draftContent = parsed?.goldenEggContent;
  if (typeof draftContent !== "string" || !draftContent.trim() ||
      draftContent.trim().length > 200) {
    throw new FeynmanEvaluationError();
  }

  return {
    eval: evalResult,
    draft: { content: draftContent.trim(), sourceRef },
  };
}
