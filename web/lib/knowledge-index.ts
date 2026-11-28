import type { KnowledgeGraph } from "./graph-types";
import { KnowledgeEntry } from "./types";
import fs from "fs";
import { PATHS } from "./env";

export interface PaperEntry {
  slug: string;
  title: string;
  author: string;
  year: number;
  topics: string[];
}

interface KBConcept {
  slug: string;
  title: string;
  file: string;
  concepts: string[];
  prerequisites: string[];
  professor: string;
  difficulty: number;
}

interface KnowledgeBase {
  label: string;
  description: string;
  concepts: Record<string, KBConcept>;
  order: string[];
}

// Lazy-load: reads from disk at runtime instead of compile-time import
// This prevents personal data from being baked into JS bundles
let _cachedData: any = null;
let _dataVersion = "";

function loadData(): any {
  try {
    if (PATHS.knowledgeIndex && fs.existsSync(PATHS.knowledgeIndex)) {
      const stat = fs.statSync(PATHS.knowledgeIndex);
      const version = `${stat.mtimeMs}:${stat.size}`;
      if (_cachedData && _dataVersion === version) return _cachedData;
      const parsed = JSON.parse(fs.readFileSync(PATHS.knowledgeIndex, "utf-8"));
      if (!parsed || typeof parsed.knowledgeBases !== "object" || !parsed.knowledgeBases || Array.isArray(parsed.knowledgeBases)) throw new Error("知识库索引格式损坏");
      _cachedData = parsed;
      _dataVersion = version;
      return _cachedData;
    }
  } catch (error) {
    _cachedData = null;
    _dataVersion = "";
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  _cachedData = { knowledgeBases: {}, papers: [] };
  return _cachedData;
}

function defaultKB(): KnowledgeBase | undefined {
  const kbs = loadData().knowledgeBases as Record<string, KnowledgeBase>;
  const key = Object.keys(kbs)[0];
  return key ? kbs[key] : undefined;
}

function getKB(name: string): KnowledgeBase | undefined {
  const kbs = loadData().knowledgeBases as Record<string, KnowledgeBase>;
  return kbs[name];
}

let _cachedGraph: KnowledgeGraph | null = null;
let _cacheTime = 0;
const CACHE_TTL_MS = 30_000; // invalidate after 30s

function getGraph(): KnowledgeGraph | null {
  const now = Date.now();
  if (_cachedGraph && now - _cacheTime < CACHE_TTL_MS) return _cachedGraph;
  try {
    const gPath = PATHS.graphJson;
    if (gPath && fs.existsSync(gPath)) {
      _cachedGraph = JSON.parse(fs.readFileSync(gPath, "utf-8")) as KnowledgeGraph;
      _cacheTime = now;
    }
  } catch {}
  return _cachedGraph;
}

export function getGraphAwareConcept(slug: string, kbName?: string): KnowledgeEntry | undefined {
  const graph = getGraph();
  if (graph) {
    const node = graph.nodes.find((n) => n.slug === slug || n.id === slug);
    if (node) {
      return {
        slug: node.slug || node.id,
        title: node.title || node.label,
        file: node.source_file || "",
        concepts: node.concepts || [],
        prerequisites: [], // graph edges used separately
        professor: node.professor || "主讲教师",
        difficulty: node.difficulty || 3,
        completed: node.completed ?? false,
      };
    }
  }
  return getConcept(slug, kbName);
}

export function getConcept(slug: string, kbName?: string): KnowledgeEntry | undefined {
  if (kbName) {
    const kb = getKB(kbName);
    if (!kb) return undefined;
    const entry = kb.concepts[slug];
    return entry ? { ...entry, completed: false } : undefined;
  }
  // Search all KBs — the concept may live in any of them
  const kbs = loadData().knowledgeBases as Record<string, KnowledgeBase>;
  for (const kb of Object.values(kbs)) {
    const entry = kb.concepts[slug];
    if (entry) return { ...entry, completed: false };
  }
  return undefined;
}

export function getAllConcepts(kbName?: string): KnowledgeEntry[] {
  if (kbName) {
    const kb = getKB(kbName);
    if (!kb) return [];
    return Object.values(kb.concepts).map((e) => ({ ...e, completed: false }));
  }
  // Return all concepts across all KBs
  const kbs = loadData().knowledgeBases as Record<string, KnowledgeBase>;
  const result: KnowledgeEntry[] = [];
  for (const kb of Object.values(kbs)) {
    for (const e of Object.values(kb.concepts)) {
      result.push({ ...e, completed: false });
    }
  }
  return result;
}

export function getNextConcept(completedSlugs: string[], kbName?: string): KnowledgeEntry | null {
  const kb = kbName ? getKB(kbName) : defaultKB();
  if (!kb) return null;
  for (const slug of kb.order) {
    if (completedSlugs.includes(slug)) continue;
    const entry = kb.concepts[slug];
    if (!entry) continue;
    const prereqsMet = entry.prerequisites.every((p: string) => completedSlugs.includes(p));
    if (prereqsMet) return { ...entry, completed: false };
  }
  return null;
}

export function getPrerequisites(slug: string, kbName?: string): KnowledgeEntry[] {
  const entry = getConcept(slug, kbName);
  if (!entry) return [];
  return entry.prerequisites
    .map((p) => getConcept(p, kbName))
    .filter(Boolean) as KnowledgeEntry[];
}

export function getProfessorForConcept(slug: string, kbName?: string): string {
  return getConcept(slug, kbName)?.professor ?? "主讲教师";
}

export function getAllPapers(): PaperEntry[] {
  return (loadData().papers || []) as PaperEntry[];
}

export function getPaper(slug: string): PaperEntry | undefined {
  return getAllPapers().find((p) => p.slug === slug);
}

export function listKnowledgeBases(): { key: string; label: string; description: string }[] {
  const kbs = loadData().knowledgeBases as Record<string, KnowledgeBase>;
  return Object.entries(kbs).map(([key, kb]) => ({
    key,
    label: kb.label,
    description: kb.description,
  }));
}
