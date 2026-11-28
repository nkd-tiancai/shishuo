import fs from "fs/promises";
import path from "path";
import type { PetState, GoldenEgg, FeynmanSession } from "./types";
import {
  validatePetState,
  validateGoldenEggsArray,
  validateFeynmanSessionsArray,
} from "./validators";
import { PATHS } from "./env";
import { fileLock } from "./file-lock";
import { stripFeynmanReasoning } from "./feynman-sanitize";

// ── 目录工具 ──

export async function ensureDir(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
}

// ── 通用读取 + 校验 ──

export async function readJsonFile<T>(filePath: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf-8")) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return fallback;
    throw error;
  }
}

/**
 * 严格读取：文件不存在返回 null，文件损坏/结构错误抛错。
 * 与 readJsonFile 的区别：不能用默认值掩盖错误。
 */
export async function readValidatedJson<T>(
  filePath: string,
  validator: (v: unknown) => T
): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, "utf-8");
    return validator(JSON.parse(raw));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw new Error(
      `Failed to parse ${filePath}: ${(err as Error).message}`
    );
  }
}

/**
 * 原子写入：先写临时文件，再 rename 替换。
 * 失败时清理临时文件，确保不残留。
 */
export async function atomicWriteJson<T>(filePath: string, data: T): Promise<void> {
  await ensureDir(path.dirname(filePath));
  const tmp = `${filePath}.tmp.${process.pid}.${crypto.randomUUID()}`;
  try {
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), "utf-8");
    await fs.rename(tmp, filePath);
  } catch (err) {
    try {
      await fs.unlink(tmp);
    } catch {
      /* 临时文件可能已不存在 */
    }
    throw err;
  }
}

// ── 进程内文件锁 (实现见 ./file-lock.ts) ──

// 重新导出，保持向后兼容
export { fileLock };

// ── 启动时清理残留临时文件 ──

export async function cleanupTempFiles(dir: string): Promise<void> {
  try {
    const files = await fs.readdir(dir);
    for (const f of files) {
      if (f.includes(".tmp.")) {
        try {
          await fs.unlink(path.join(dir, f));
        } catch {
          /* ignore */
        }
      }
    }
  } catch {
    /* 目录不存在时忽略 */
  }
}

// ── 业务存储 API（萌宠/金蛋/会话） ──

const PET_STATE_PATH = PATHS.petState;
const GOLDEN_EGGS_PATH = PATHS.goldenEggs;
const FEYNMAN_SESSIONS_PATH = PATHS.feynmanSessions;

export async function readPetState(): Promise<PetState | null> {
  return readValidatedJson<PetState>(PET_STATE_PATH, validatePetState);
}

export async function writePetState(state: PetState): Promise<void> {
  await atomicWriteJson(PET_STATE_PATH, state);
}

export async function readGoldenEggs(): Promise<GoldenEgg[]> {
  const result = await readValidatedJson<GoldenEgg[]>(
    GOLDEN_EGGS_PATH,
    validateGoldenEggsArray
  );
  return result ?? [];
}

export async function writeGoldenEggs(eggs: GoldenEgg[]): Promise<void> {
  await atomicWriteJson(GOLDEN_EGGS_PATH, eggs);
}

export async function readFeynmanSessions(): Promise<FeynmanSession[]> {
  const result = await readValidatedJson<FeynmanSession[]>(
    FEYNMAN_SESSIONS_PATH,
    validateFeynmanSessionsArray
  );
  return (result ?? []).map((session) => ({
    ...session,
    messages: session.messages.map((message) => ({
      ...message,
      content: message.role === "pet"
        ? stripFeynmanReasoning(message.content)
        : message.content,
    })),
  }));
}

export async function writeFeynmanSessions(
  sessions: FeynmanSession[]
): Promise<void> {
  await atomicWriteJson(FEYNMAN_SESSIONS_PATH, sessions);
}

export function safeFilePart(value: string): string {
  return value.replace(/[\/:*?"<>|\\]/g, "-").slice(0, 120);
}

// ── 兼容层（旧 API，供 progress-store 等使用） ──

/** 旧版非原子写（保留以兼容现有代码） */
export async function writeJsonFile<T>(filePath: string, data: T): Promise<void> {
  await atomicWriteJson(filePath, data);
}
