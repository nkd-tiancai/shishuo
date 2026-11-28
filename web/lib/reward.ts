// 奖励系统
// Phase A: 不挂宠物，只返回幂等性接口骨架
// Phase B: 接入 pet-state.json
// Phase C: 升级检测联动

import { readPetState, writePetState, fileLock } from "./server-storage";
import { finalizeEvolutionReflection, EvolutionResult } from "./evolution-engine";
import { computeGrowthStage, computeLevel } from "./pet-derivations";

const REWARDS = {
  EGG_CREATED: 10,
  EGG_FIRST_EDIT: 5,
  SESSION_COMPLETE: 20,
} as const;

export const REWARD_IDS = {
  eggCreated: (sessionId: string) => `golden-egg:${sessionId}:created`,
  eggFirstEdit: (sessionId: string) => `golden-egg:${sessionId}:first-edit`,
  sessionComplete: (sessionId: string) =>
    `feynman-session:${sessionId}:complete`,
} as const;

export interface GrantResult {
  awarded: boolean;
  newExp: number;
  newLevel: number;
  leveledUp: boolean;
  reason: "granted" | "idempotent" | "no-pet" | "blocked";
  evolution?: EvolutionResult;
}

/**
 * 发放经验（幂等 + 升级检测）
 *  - eventId 已发放过 → reason="idempotent"，不重复
 *  - 未领养宠物 → reason="no-pet"，不发放
 *  - 跨越等级 → 在锁内记录 evolution（FIX-6）
 */
export async function grantReward(
  eventId: string,
  exp: number
): Promise<GrantResult> {
  // 单锁内：检查幂等 + 写入经验 + 检测升级
  const result = await fileLock.run("pet-state", async () => {
    const state = await readPetState();
    if (!state) {
      return {
        awarded: false,
        newExp: 0,
        newLevel: 0,
        leveledUp: false,
        reason: "no-pet" as const,
      };
    }
    if (state.rewardEvents.includes(eventId)) {
      return {
        awarded: false,
        newExp: state.experience,
        newLevel: computeLevel(state.experience),
        leveledUp: false,
        reason: "idempotent" as const,
      };
    }

    const beforeExp = state.experience;
    const newExp = beforeExp + exp;
    const beforeLevel = computeLevel(beforeExp);
    const afterLevel = computeLevel(newExp);
    const leveledUp = afterLevel > beforeLevel;

    const evolutionId = leveledUp ? `evo:${eventId}` : null;
    const evolutionEventId = leveledUp ? `evolution:${eventId}` : null;
    const evolution = evolutionId
      ? {
          id: evolutionId,
          fromLevel: beforeLevel,
          toLevel: afterLevel,
          fromStage: computeGrowthStage(beforeLevel),
          toStage: computeGrowthStage(afterLevel),
          growthReflection: `${state.hatchInfo.name}：感觉对这个世界又懂了一些，Lv.${afterLevel} 了！`,
          createdAt: Date.now(),
        }
      : null;
    const newState = {
      ...state,
      experience: newExp,
      rewardEvents: evolutionEventId
        ? [...state.rewardEvents, eventId, evolutionEventId]
        : [...state.rewardEvents, eventId],
      evolutions: evolution
        ? [...state.evolutions, evolution]
        : state.evolutions,
      revision: state.revision + 1,
    };
    await writePetState(newState);

    return {
      awarded: true,
      newExp,
      newLevel: afterLevel,
      leveledUp,
      reason: "granted" as const,
      // 携带上下文字段，给锁外的 evolution 处理使用
      _evolutionId: evolutionId,
    };
  });

  // 锁外：调用 LLM 生成感言（不阻塞其他奖励）
  let evolution: EvolutionResult | undefined;
  if (result.awarded && result.leveledUp) {
    const evo = await finalizeEvolutionReflection(
      (result as any)._evolutionId as string
    );
    if (evo) evolution = evo;
  }

  // 清理内部字段
  const { _evolutionId, ...clean } = result as any;
  return { ...clean, evolution };
}

export { computeLevel };
