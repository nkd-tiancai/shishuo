// Central path configuration — all paths derived from env vars
// Web mode: CONTENT_ROOT in .env.local
// Electron mode: ELECTRON_DATA_DIR injected by main process

const ROOT = process.env.ELECTRON_DATA_DIR || process.env.CONTENT_ROOT || "";
export const IS_ELECTRON = !!process.env.ELECTRON_MODE;

function resolve(sub: string): string {
  return ROOT ? `${ROOT.replace(/\\/g, "/").replace(/\/$/, "")}/${sub}` : "";
}

export const PATHS = {
  tutoringRoot: resolve("辅导"),
  markdownDir: resolve("辅导/markdown"),
  teacherDir: resolve("辅导/teacher"),
  papersDir: resolve("辅导/机器学习论文"),
  webDataDir: resolve("web/data"),
  graphJson: resolve("web/data/graph.json"),
  knowledgeIndex: resolve("web/data/knowledge-index.json"),
  progressIndex: resolve("web/data/progress-index.json"),
  petState: resolve("web/data/pet-state.json"),
  goldenEggs: resolve("web/data/golden-eggs.json"),
  feynmanSessions: resolve("web/data/feynman-sessions.json"),
} as const;

export function pathOrThrow(key: keyof typeof PATHS): string {
  const p = PATHS[key];
  if (!p) throw new Error(`CONTENT_ROOT not set — cannot resolve ${key}. Create .env.local with CONTENT_ROOT=...`);
  return p;
}

