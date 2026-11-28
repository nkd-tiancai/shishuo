// 萌宠状态存储
// 客户端 API 入口；底层由 server-storage 提供原子写

import {
  readPetState,
  writePetState,
  fileLock,
} from "./server-storage";
import { HATCH_EXP } from "./pet-derivations";
import { initPetDialogueLog } from "./feynman-session-store";
import { getProgress } from "./progress-store";
import type { PetState, Personality, Species } from "./types";

const HATCH_UNLOCK_THRESHOLD = 3;

export class PetHatchError extends Error {
  readonly status: 400 | 403 | 409;

  constructor(message: string, status: 400 | 403 | 409) {
    super(message);
    this.name = "PetHatchError";
    this.status = status;
  }
}

export async function getPet(): Promise<PetState | null> {
  return readPetState();
}

export interface HatchEligibility {
  canHatch: boolean;
  reason: "ok" | "already-hatched" | "not-enough-lessons";
  learnedCount: number;
}

export async function checkHatchEligibility(): Promise<HatchEligibility> {
  const existing = await readPetState();
  if (existing) {
    return {
      canHatch: false,
      reason: "already-hatched",
      learnedCount: 0,
    };
  }
  const progress = await getProgress();
  const learnedCount = progress.learned.length;
  if (learnedCount < HATCH_UNLOCK_THRESHOLD) {
    return {
      canHatch: false,
      reason: "not-enough-lessons",
      learnedCount,
    };
  }
  return { canHatch: true, reason: "ok", learnedCount };
}

export async function hatchPet(args: {
  name: string;
  species: Species;
  personality: Personality;
}): Promise<PetState> {
  return fileLock.run("pet-state", async () => {
    const existing = await readPetState();
    if (existing) {
      throw new PetHatchError("已经领养过宠物了", 409);
    }
    const progress = await getProgress();
    if (progress.learned.length < HATCH_UNLOCK_THRESHOLD) {
      throw new PetHatchError(
        `还需完成 ${HATCH_UNLOCK_THRESHOLD - progress.learned.length} 节课才能解锁萌宠`,
        403
      );
    }

    const name = args.name.trim();
    if (!name || name.length > 20) {
      throw new PetHatchError("名字需要 1-20 字符", 400);
    }

    const state: PetState = {
      hatchInfo: {
        name,
        species: args.species,
        personality: args.personality,
        hatchedAt: Date.now(),
      },
      experience: HATCH_EXP,
      rewardEvents: [],
      evolutions: [],
      revision: 1,
    };

    await writePetState(state);

    // 同步初始化对话日志文件
    try {
      await initPetDialogueLog({
        petName: name,
        species: args.species,
        personality: args.personality,
        hatchedAt: state.hatchInfo.hatchedAt,
      });
    } catch (err) {
      console.warn("初始化对话日志失败（不影响领养）:", err);
    }

    return state;
  });
}

export async function recordEvolution(
  fromLevel: number,
  toLevel: number,
  fromStage: string,
  toStage: string,
  growthReflection: string
): Promise<void> {
  return fileLock.run("pet-state", async () => {
    const state = await readPetState();
    if (!state) throw new Error("Pet not found");
    const next = {
      ...state,
      evolutions: [
        ...state.evolutions,
        {
          id: `evo-${Date.now()}`,
          fromLevel,
          toLevel,
          fromStage: fromStage as any,
          toStage: toStage as any,
          growthReflection,
          createdAt: Date.now(),
        },
      ],
      revision: state.revision + 1,
    };
    await writePetState(next);
  });
}
