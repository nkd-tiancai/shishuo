// 运行时类型守卫 — 用于 JSON 反序列化时的结构校验
// 防止"合法 JSON 但结构错误"的情况

import type {
  PetState, PetHatchInfo, PetEvolution,
  GoldenEgg, EvalEvidence, EvalDimension,
  FeynmanSession, PetMessage,
  Species, Personality, GrowthStage
} from "./types";

// ── 原子类型守卫 ──

export function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function isString(v: unknown): v is string {
  return typeof v === "string";
}

export function isNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

export function isBoolean(v: unknown): v is boolean {
  return typeof v === "boolean";
}

export function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every(isString);
}

// ── 枚举校验 ──

const SPECIES: readonly Species[] = ["dragon"];
const PERSONALITIES: readonly Personality[] = ["curious", "patient", "playful", "wise"];
const GROWTH_STAGES: readonly GrowthStage[] = ["larva", "juvenile", "adult", "enlightened"];

export function isSpecies(v: unknown): v is Species {
  return isString(v) && (SPECIES as readonly string[]).includes(v);
}

export function isPersonality(v: unknown): v is Personality {
  return isString(v) && (PERSONALITIES as readonly string[]).includes(v);
}

export function isGrowthStage(v: unknown): v is GrowthStage {
  return isString(v) && (GROWTH_STAGES as readonly string[]).includes(v);
}

// ── 实体守卫 ──

export function isPetHatchInfo(v: unknown): v is PetHatchInfo {
  if (!isObject(v)) return false;
  return (
    isString(v.name) && v.name.length > 0 && v.name.length <= 20 &&
    isSpecies(v.species) &&
    isPersonality(v.personality) &&
    isNumber(v.hatchedAt) && v.hatchedAt > 0
  );
}

export function isPetEvolution(v: unknown): v is PetEvolution {
  if (!isObject(v)) return false;
  return (
    isString(v.id) &&
    isNumber(v.fromLevel) && isNumber(v.toLevel) &&
    isGrowthStage(v.fromStage) && isGrowthStage(v.toStage) &&
    isString(v.growthReflection) &&
    isNumber(v.createdAt)
  );
}

export function isPetState(v: unknown): v is PetState {
  if (!isObject(v)) return false;
  return (
    isPetHatchInfo(v.hatchInfo) &&
    isNumber(v.experience) && v.experience >= 0 &&
    isStringArray(v.rewardEvents) &&
    Array.isArray(v.evolutions) && v.evolutions.every(isPetEvolution) &&
    isNumber(v.revision) && v.revision >= 0
  );
}

export function isEvalDimension(v: unknown): v is EvalDimension {
  if (!isObject(v)) return false;
  return (
    isNumber(v.score) && v.score >= 0 && v.score <= 1 &&
    isString(v.evidence) &&
    isString(v.missing)
  );
}

export function isEvalEvidence(v: unknown): v is EvalEvidence {
  if (!isObject(v)) return false;
  return (
    isEvalDimension(v.clarity) &&
    isEvalDimension(v.completeness) &&
    isEvalDimension(v.depth) &&
    isNumber(v.overall)
  );
}

export function isPetMessage(v: unknown): v is PetMessage {
  if (!isObject(v)) return false;
  return (
    isString(v.id) &&
    (v.role === "pet" || v.role === "user" || v.role === "system") &&
    isString(v.content) &&
    isNumber(v.timestamp) &&
    (v.referencedRefs === undefined || isStringArray(v.referencedRefs))
  );
}

export function isFeynmanSession(v: unknown): v is FeynmanSession {
  if (!isObject(v)) return false;
  return (
    isString(v.id) &&
    isString(v.lessonSlug) &&
    isNumber(v.startedAt) &&
    (v.endedAt === null || isNumber(v.endedAt)) &&
    Array.isArray(v.messages) && v.messages.every(isPetMessage) &&
    (v.evalSnapshot === undefined || isEvalEvidence(v.evalSnapshot)) &&
    (v.goldenEggDraft === undefined ||
      (isObject(v.goldenEggDraft) &&
        isString(v.goldenEggDraft.content) &&
        (v.goldenEggDraft.sourceRef === null || isString(v.goldenEggDraft.sourceRef)))) &&
    isPersonality(v.petPersonality) &&
    isString(v.petName)
  );
}

export function isGoldenEgg(v: unknown): v is GoldenEgg {
  if (!isObject(v)) return false;
  return (
    isString(v.id) &&
    isString(v.sessionId) &&
    isString(v.lessonSlug) &&
    isString(v.content) &&
    (v.sourceRef === null || isString(v.sourceRef)) &&
    isString(v.sourceText) &&
    isEvalEvidence(v.evalSnapshot) &&
    isBoolean(v.isEdited) &&
    isNumber(v.createdAt) &&
    isNumber(v.updatedAt)
  );
}

// ── 抛错式校验（用于读取时的强校验） ──

export function validatePetState(v: unknown): PetState {
  if (!isPetState(v)) {
    throw new Error(`Invalid PetState structure: ${JSON.stringify(v).slice(0, 200)}`);
  }
  return v;
}

export function validateGoldenEgg(v: unknown): GoldenEgg {
  if (!isGoldenEgg(v)) {
    throw new Error(`Invalid GoldenEgg structure: ${JSON.stringify(v).slice(0, 200)}`);
  }
  return v;
}

export function validateFeynmanSession(v: unknown): FeynmanSession {
  if (!isFeynmanSession(v)) {
    throw new Error(`Invalid FeynmanSession structure: ${JSON.stringify(v).slice(0, 200)}`);
  }
  return v;
}

// 数组校验辅助
export function validateGoldenEggsArray(v: unknown): GoldenEgg[] {
  if (!Array.isArray(v)) {
    throw new Error(`golden-eggs.json must be array, got ${typeof v}`);
  }
  return v.map(validateGoldenEgg);
}

export function validateFeynmanSessionsArray(v: unknown): FeynmanSession[] {
  if (!Array.isArray(v)) {
    throw new Error(`feynman-sessions.json must be array, got ${typeof v}`);
  }
  return v.map(validateFeynmanSession);
}
