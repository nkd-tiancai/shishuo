import path from "path";
import { PATHS } from "./env";
import { readJsonFile, writeJsonFile, fileLock } from "./server-storage";
import { calculateLearningStreak } from "./learning-utils";

export interface ProgressData {
  learned: string[];
  streak: number;
  lastClassAt: number;
}

const DEFAULT_PROGRESS: ProgressData = { learned: [], streak: 0, lastClassAt: 0 };

export function progressFilePath(): string {
  return PATHS.progressIndex || path.join(PATHS.webDataDir, "progress-index.json");
}

export async function getProgress(): Promise<ProgressData> {
  const data = await readJsonFile<ProgressData>(progressFilePath(), DEFAULT_PROGRESS);
  if (!data || !Array.isArray(data.learned) || data.learned.some(s => typeof s !== "string") || !Number.isFinite(data.streak) || !Number.isFinite(data.lastClassAt)) throw new Error("学习进度文件损坏，已停止写入，请从备份恢复");
  return data;
}

export async function saveProgressIndex(data: ProgressData): Promise<ProgressData> {
  await writeJsonFile(progressFilePath(), data);
  return data;
}

export async function markConceptLearned(
  conceptSlug: string,
  timestamp = Date.now()
): Promise<ProgressData> {
  return fileLock.run(progressFilePath(), async () => {
  const progress = await getProgress();
  const learned = progress.learned.includes(conceptSlug)
    ? progress.learned
    : [...progress.learned, conceptSlug];
  const streak = calculateLearningStreak(
    progress.streak,
    progress.lastClassAt,
    timestamp
  );

  return saveProgressIndex({ learned, streak, lastClassAt: timestamp });
  });
}
