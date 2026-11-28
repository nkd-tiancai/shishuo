export interface Character {
  name: string;
  role: "professor" | "classmate";
  file: string;
  color: string;
  initial: string;
  subject: string[];
}

export interface KnowledgeEntry {
  materialType?: "note";
  slug: string;
  title: string;
  file: string;
  section?: string;
  sections?: string[];
  concepts: string[];
  prerequisites: string[];
  professor: string;
  difficulty: number;
  completed?: boolean;
}

export interface ChatMessage {
  role: string;
  speakerId?: string;
  content: string;
  timestamp: number;
}

// ========== 萌宠相关 (Phase A/B) ==========

export type Species = "dragon";  // MVP 仅 dragon
export type Personality = "curious" | "patient" | "playful" | "wise";
export type GrowthStage = "larva" | "juvenile" | "adult" | "enlightened";

export interface PetHatchInfo {
  name: string;
  species: Species;
  personality: Personality;
  hatchedAt: number;
}

export interface PetEvolution {
  id: string;
  fromLevel: number;
  toLevel: number;
  fromStage: GrowthStage;
  toStage: GrowthStage;
  growthReflection: string;
  createdAt: number;
}

export interface PetState {
  hatchInfo: PetHatchInfo;
  experience: number;
  rewardEvents: string[];
  evolutions: PetEvolution[];
  revision: number;
}

// ========== 费曼会话 ==========

export interface PetMessage {
  id: string;
  requestId?: string;
  role: "pet" | "user" | "system";
  content: string;
  referencedRefs?: string[];
  timestamp: number;
}

export interface GoldenEggDraft {
  content: string;
  sourceRef: string | null;
}

export interface FeynmanSession {
  id: string;
  requestId?: string;
  openingSegments?: Array<{ id: string; preview: string }>;
  lessonTitle?: string;
  lessonSlug: string;
  knowledgePoint?: string;
  petName: string;
  petPersonality: Personality;
  startedAt: number;
  endedAt: number | null;
  messages: PetMessage[];
  evalSnapshot?: EvalEvidence;
  goldenEggDraft?: GoldenEggDraft;
}

// ========== 评价 ==========

export interface EvalDimension {
  score: number;
  evidence: string;
  missing: string;
}

export interface EvalEvidence {
  clarity: EvalDimension;
  completeness: EvalDimension;
  depth: EvalDimension;
  overall: number;
}

// ========== 知识金蛋 ==========

export interface GoldenEgg {
  id: string;
  sessionId: string;
  lessonSlug: string;
  content: string;
  sourceRef: string | null;
  sourceText: string;
  evalSnapshot: EvalEvidence;
  isEdited: boolean;
  createdAt: number;
  updatedAt: number;
}

// ========== 教材段落 ==========

export interface Segment {
  id: string;
  index: number;
  content: string;
}

export const CHARACTERS: Character[] = [
  {
    name: "马超",
    role: "professor",
    file: "teacher/马超.md",
    color: "#d4a574",
    initial: "马",
    subject: ["math", "statistics"],
  },
  {
    name: "九雀",
    role: "professor",
    file: "teacher/九雀.md",
    color: "#9b7ec4",
    initial: "九",
    subject: ["probability", "ml-theory"],
  },
  {
    name: "牢施",
    role: "classmate",
    file: "teacher/牢施.md",
    color: "#e8937b",
    initial: "施",
    subject: [],
  },
  {
    name: "小华",
    role: "classmate",
    file: "teacher/小华.md",
    color: "#7aaf8c",
    initial: "华",
    subject: [],
  },
];
