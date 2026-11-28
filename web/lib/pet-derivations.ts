// 萌宠派生计算：等级/成长阶段/进度
// 只计算，不持久化（保证单一事实源）

import type { GrowthStage, PetState } from "./types";

const LEVEL_THRESHOLDS = [0, 100, 300, 600, 1000, 1500] as const;
const MAX_LEVEL = 6;

export function computeLevel(experience: number): number {
  if (experience < LEVEL_THRESHOLDS[1]) return 1;
  if (experience < LEVEL_THRESHOLDS[2]) return 2;
  if (experience < LEVEL_THRESHOLDS[3]) return 3;
  if (experience < LEVEL_THRESHOLDS[4]) return 4;
  if (experience < LEVEL_THRESHOLDS[5]) return 5;
  return 6;
}

export function computeGrowthStage(level: number): GrowthStage {
  // 领养后起步就是 larva；egg 仅用于未领养（PetState 为 null）
  if (level <= 1) return "larva";
  if (level <= 3) return "juvenile";
  if (level <= 5) return "adult";
  return "enlightened";
}

export function levelProgress(experience: number): {
  level: number;
  current: number;
  required: number;
  percentage: number;
  nextLevel: number | null;
} {
  const level = computeLevel(experience);
  if (level >= MAX_LEVEL) {
    return {
      level,
      current: experience,
      required: experience,
      percentage: 1,
      nextLevel: null,
    };
  }
  const currentThreshold = LEVEL_THRESHOLDS[level - 1];
  const nextThreshold = LEVEL_THRESHOLDS[level];
  const current = experience - currentThreshold;
  const required = nextThreshold - currentThreshold;
  return {
    level,
    current,
    required,
    percentage: Math.max(0, Math.min(1, current / required)),
    nextLevel: level + 1,
  };
}

export const HATCH_EXP = 50;  // 破壳即给 50 exp（Lv.1 larva）
export const MAX_PET_LEVEL = MAX_LEVEL;

export function updateEvolutionReflection(
  state: PetState,
  evolutionId: string,
  reflection: string
): PetState {
  const index = state.evolutions.findIndex((item) => item.id === evolutionId);
  if (index === -1) return state;

  const evolutions = [...state.evolutions];
  evolutions[index] = {
    ...evolutions[index],
    growthReflection: reflection,
  };
  return {
    ...state,
    evolutions,
    revision: state.revision + 1,
  };
}
