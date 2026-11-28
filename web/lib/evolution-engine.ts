// 升级检测 + 成长感言生成
//
// FIX-6: 防并发奖励下产生重复/错误跨度的进化记录
// - 用唯一 evolution-event-id 标记本次升级
// - 该 id 写入 PetState.rewardEvents 中，下次相同 id 不重复记录
// - LLM 感言在锁外等待

import { chat, routeForFeynman } from "./llm-router";
import { fileLock, readPetState, writePetState } from "./server-storage";
import {
  updateEvolutionReflection,
} from "./pet-derivations";
import type { PetState, GrowthStage, PetEvolution } from "./types";

export interface EvolutionResult {
  triggered: boolean;
  fromLevel: number;
  toLevel: number;
  fromStage: GrowthStage;
  toStage: GrowthStage;
  growthReflection: string;
  newState: PetState;
}

export async function finalizeEvolutionReflection(
  evolutionId: string
): Promise<EvolutionResult | null> {
  const initialState = await readPetState();
  const evolution = initialState?.evolutions.find(
    (item) => item.id === evolutionId
  );
  if (!initialState || !evolution) return null;

  const reflection = await generateReflection({
    petName: initialState.hatchInfo.name,
    personality: initialState.hatchInfo.personality,
    fromLevel: evolution.fromLevel,
    toLevel: evolution.toLevel,
    fromStage: evolution.fromStage,
    toStage: evolution.toStage,
  });

  return fileLock.run("pet-state", async () => {
    const state = await readPetState();
    if (!state) return null;
    const current = state.evolutions.find((item) => item.id === evolutionId);
    if (!current) return null;

    const next = reflection
      ? updateEvolutionReflection(state, evolutionId, reflection)
      : state;
    if (next !== state) await writePetState(next);
    const updated = next.evolutions.find((item) => item.id === evolutionId)!;
    return toEvolutionResult(updated, next);
  });
}

function toEvolutionResult(
  evolution: PetEvolution,
  state: PetState
): EvolutionResult {
  return {
    triggered: true,
    fromLevel: evolution.fromLevel,
    toLevel: evolution.toLevel,
    fromStage: evolution.fromStage,
    toStage: evolution.toStage,
    growthReflection: evolution.growthReflection,
    newState: state,
  };
}

async function generateReflection(args: {
  petName: string;
  personality: string;
  fromLevel: number;
  toLevel: number;
  fromStage: GrowthStage;
  toStage: GrowthStage;
}): Promise<string | null> {
  try {
    const prompt = `你是萌宠"${args.petName}"，性格是${args.personality}。
你刚刚从 Lv.${args.fromLevel}(${args.fromStage}) 进化到 Lv.${args.toLevel}(${args.toStage})。

请用 1-2 句话写出此刻的内心独白，要求：
- 第一人称（"我"）
- 体现你的性格特点
- 表达对学习的感悟
- 不要超过 80 字
- 不要提到"升级""进化"等元词

只输出感言文本，不要加名字前缀。`;

    const reply = await chat(routeForFeynman(), [
      { role: "user", content: prompt },
    ], { purpose: "feynman", temperature: 0.8, maxTokens: 200 });

    const trimmed = reply.trim();
    if (trimmed.length < 5) return null;
    return trimmed;
  } catch {
    return null;
  }
}
