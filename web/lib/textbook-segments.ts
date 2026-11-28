// 教材分段：把整章 markdown 按段落切分，分配稳定 ID
// 供费曼模式引用验证使用

import { readTextbookChapter } from "./data-adapter";
import { getConcept } from "./knowledge-index";
import type { Segment } from "./types";

/**
 * 按空行分割段落，每段分配 id "p1", "p2"...
 * 段落过滤：去掉空段落、过短段落、纯标题段落
 */
export function splitIntoSegments(text: string): Segment[] {
  const rawSegments = text.split(/\n\n+/);
  const result: Segment[] = [];
  let index = 0;
  for (const raw of rawSegments) {
    const content = raw.trim();
    // 过滤：空段落、纯 markdown 标题、纯分隔线、过短内容
    if (!content) continue;
    if (content.match(/^#{1,6}\s*$/)) continue;
    if (content.match(/^[-=*]{3,}$/)) continue;
    if (content.length < 5) continue;
    result.push({
      id: `p${index + 1}`,
      index: index + 1,
      content,
    });
    index++;
  }
  return result;
}

/**
 * 加载某课程的所有段落（带缓存）
 */
const segmentsCache = new Map<string, { ts: number; segments: Segment[] }>();
const CACHE_TTL_MS = 30_000;

export async function loadSegments(lessonSlug: string): Promise<Segment[]> {
  const cached = segmentsCache.get(lessonSlug);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.segments;
  }

  const concept = getConcept(lessonSlug);
  if (!concept) {
    throw new Error(`Lesson not found: ${lessonSlug}`);
  }

  const text = await readTextbookChapter(concept.file, concept.section ?? "");
  const segments = splitIntoSegments(text);
  segmentsCache.set(lessonSlug, { ts: Date.now(), segments });
  return segments;
}

/**
 * 验证引用 ID 是否存在，返回原文
 * 用于 LLM 评价后服务端二次校验
 */
export async function verifyRef(
  lessonSlug: string,
  refId: string
): Promise<{ valid: boolean; content: string | null }> {
  const segments = await loadSegments(lessonSlug);
  const seg = segments.find((s) => s.id === refId);
  return seg
    ? { valid: true, content: seg.content }
    : { valid: false, content: null };
}

/**
 * 把段落列表格式化为 LLM 可用的形式
 */
export function formatSegmentsForPrompt(segments: Segment[]): string {
  return segments
    .map((s) => `[${s.id}] ${s.content}`)
    .join("\n\n");
}
