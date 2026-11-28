// 知识金蛋存储
// 幂等：每个 sessionId 最多对应一枚金蛋

import { randomUUID } from "crypto";
import {
  readGoldenEggs,
  writeGoldenEggs,
  fileLock,
} from "./server-storage";
import { verifyRef } from "./textbook-segments";
import type { GoldenEgg, GoldenEggDraft, EvalEvidence } from "./types";

export async function listEggs(filter?: {
  lessonSlug?: string;
  sessionId?: string;
}): Promise<GoldenEgg[]> {
  const eggs = await readGoldenEggs();
  if (!filter) return eggs;
  return eggs.filter((e) => {
    if (filter.lessonSlug && e.lessonSlug !== filter.lessonSlug) return false;
    if (filter.sessionId && e.sessionId !== filter.sessionId) return false;
    return true;
  });
}

export async function getEgg(id: string): Promise<GoldenEgg | null> {
  const eggs = await readGoldenEggs();
  return eggs.find((e) => e.id === id) ?? null;
}

export async function getEggBySessionId(sessionId: string): Promise<GoldenEgg | null> {
  const eggs = await readGoldenEggs();
  return eggs.find((e) => e.sessionId === sessionId) ?? null;
}

/**
 * 创建金蛋（按 sessionId 幂等）
 * - 同 sessionId 重复调用：返回已存在金蛋，不创建新的
 * - sourceRef 由服务端按 lessonSlug 重新验证；无效则降级为 null
 * - sourceText 由服务端读教材原文，不信任客户端
 */
export async function createEgg(args: {
  sessionId: string;
  lessonSlug: string;
  content: string;
  draft: GoldenEggDraft;
  evalSnapshot: EvalEvidence;
}): Promise<GoldenEgg> {
  return fileLock.run("golden-eggs", async () => {
    const eggs = await readGoldenEggs();

    // 幂等检查
    const existing = eggs.find((e) => e.sessionId === args.sessionId);
    if (existing) return existing;

    // 服务端验证 sourceRef
    let verifiedRef: string | null = null;
    let sourceText = "";
    if (args.draft.sourceRef) {
      const result = await verifyRef(args.lessonSlug, args.draft.sourceRef);
      if (result.valid && result.content) {
        verifiedRef = args.draft.sourceRef;
        sourceText = result.content;
      }
      // 无效引用：verifiedRef 保持 null, sourceText 为空字符串
    }

    const egg: GoldenEgg = {
      id: `egg-${randomUUID()}`,
      sessionId: args.sessionId,
      lessonSlug: args.lessonSlug,
      content: args.content,
      sourceRef: verifiedRef,
      sourceText,
      evalSnapshot: args.evalSnapshot,
      isEdited: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    await writeGoldenEggs([...eggs, egg]);
    return egg;
  });
}

export async function updateEgg(
  id: string,
  content: string
): Promise<GoldenEgg | null> {
  return fileLock.run("golden-eggs", async () => {
    const eggs = await readGoldenEggs();
    const idx = eggs.findIndex((e) => e.id === id);
    if (idx === -1) return null;
    const existing = eggs[idx];
    eggs[idx] = {
      ...existing,
      content,
      isEdited: true,
      updatedAt: Date.now(),
    };
    await writeGoldenEggs(eggs);
    return eggs[idx];
  });
}

export async function deleteEgg(id: string): Promise<boolean> {
  return fileLock.run("golden-eggs", async () => {
    const eggs = await readGoldenEggs();
    const filtered = eggs.filter((e) => e.id !== id);
    if (filtered.length === eggs.length) return false;
    await writeGoldenEggs(filtered);
    return true;
  });
}
