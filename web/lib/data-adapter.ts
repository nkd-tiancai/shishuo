// Data adapter: abstracts file system vs Electron IPC
// Web mode: uses file-reader (API calls to filesystem)
// Electron mode: uses window.electronAPI (IPC to SQLite)

import { readAllTeacherFiles as fsReadAll, readTeacherFiles as fsReadFiles, readTextbookChapter as fsReadChapter } from "./file-reader";

// ── Cache for readAllTeacherFiles ──

const CACHE_TTL_MS = 30_000; // 30 秒 TTL，与 knowledge-index.ts 保持一致
let teacherFilesCache: { result: Record<string, string>; ts: number } | null = null;

function getCachedTeacherFiles(): Record<string, string> | null {
  if (teacherFilesCache && Date.now() - teacherFilesCache.ts < CACHE_TTL_MS) {
    return teacherFilesCache.result;
  }
  return null;
}

function setCachedTeacherFiles(result: Record<string, string>): void {
  teacherFilesCache = { result, ts: Date.now() };
}

interface ElectronAPI {
  getFile: (key: string) => Promise<string>;
  setFile: (key: string, content: string) => Promise<void>;
  listFiles: () => Promise<string[]>;
  importCharacter: (data: any) => Promise<void>;
  getSetting: (key: string) => Promise<string | null>;
  setSetting: (key: string, value: string) => Promise<void>;
}

function getElectronAPI(): ElectronAPI | null {
  if (typeof window !== "undefined" && (window as any).electronAPI) {
    return (window as any).electronAPI as ElectronAPI;
  }
  return null;
}

export function isElectron(): boolean {
  return getElectronAPI() !== null;
}

// ── Teacher Files ──

// Mapping: teacher/*.md keys for Electron mode → SQLite files table
const TEACHER_FILE_KEYS = [
  "system.md", "system_detail.md", "learner_profile.md", "progress.md",
  "diary.md", "wechat_group.md", "知识地图.md", "action-library.md",
  "主讲教师.md", "助教.md", "同学甲.md", "同学乙.md",
  "private_同学甲.md", "private_同学乙.md",
  "private_同学甲(2).md", "private_同学乙(2).md",
  "classroom_同学甲_examples.md", "classroom_同学乙_examples.md",
  "milestone_同学甲.json", "milestone_同学乙.json",
];

export async function readAllTeacherFiles(): Promise<Record<string, string>> {
  // ── 30 秒 TTL 缓存，避免每次聊天请求重新读取 ~24 个文件 ──
  const cached = getCachedTeacherFiles();
  if (cached) return cached;

  const ea = getElectronAPI();
  let result: Record<string, string>;

  if (!ea) {
    // Web mode: use existing file-reader
    result = await fsReadAll();
  } else {
    // Electron mode: load from database
    result = {};
    const availableKeys = await ea.listFiles();
    for (const key of TEACHER_FILE_KEYS) {
      if (availableKeys.includes(key)) {
        result[key] = await ea.getFile(key);
      }
    }
  }

  setCachedTeacherFiles(result);
  return result;
}

// Conversation memory and edited prompts must be visible on the next request.
export async function readTeacherFiles(names: string[]): Promise<Record<string, string>> {
  const ea = getElectronAPI();
  if (!ea) return fsReadFiles(names);
  const available = await ea.listFiles();
  return Object.fromEntries(await Promise.all(names.map(async name => [
    name, available.includes(name) ? await ea.getFile(name) : "",
  ])));
}

// ── Textbook Content ──

export async function readTextbookChapter(file: string, section: string | string[]): Promise<string> {
  const ea = getElectronAPI();
  if (!ea) {
    return fsReadChapter(file, section);
  }

  // In Electron mode, chapters are stored in concepts table
  // For now, fall back to files table keyed by "textbook:{file}:{section}"
  const key = `textbook:${file}:${section}`;
  return ea.getFile(key);
}

// ── Write Helpers ──

export async function saveTeacherFile(key: string, content: string): Promise<void> {
  const ea = getElectronAPI();
  if (!ea) return; // Web mode: files written by API routes
  await ea.setFile(key, content);
}

// ── Settings ──

export async function getSetting(key: string): Promise<string | null> {
  const ea = getElectronAPI();
  if (!ea) return null;
  return ea.getSetting(key);
}

export async function setSetting(key: string, value: string): Promise<void> {
  const ea = getElectronAPI();
  if (!ea) return;
  await ea.setSetting(key, value);
}

// ── Character Import ──

export async function importCharacter(data: {
  name: string;
  description?: string;
  personality?: string;
  avatar?: string;
}): Promise<void> {
  const ea = getElectronAPI();
  if (ea?.importCharacter) {
    await ea.importCharacter(data);
  } else {
    await fetch("/api/characters", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  }
}
