// 费曼会话存储
// 状态数据存 JSON；对话内容追加到 辅导/teacher/pet-对话-{name}.md

import { randomUUID } from "crypto";
import {
  readFeynmanSessions,
  writeFeynmanSessions,
  fileLock,
} from "./server-storage";
import {
  stripFeynmanReasoning,
} from "./feynman-sanitize";
import {
  appendDialogueTurn,
  createDialogueLog,
} from "./pet-dialogue-store";
import { readPetState } from "./server-storage";
import { hasFailedFeynmanEvaluation } from "./feynman-policy";
import type {
  FeynmanSession,
  PetMessage,
  EvalEvidence,
  GoldenEggDraft,
  Personality,
} from "./types";

const PET_NAME_PLACEHOLDER = "学习伙伴";

export class FeynmanRequestError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export function feynmanRequestId(value: unknown): string {
  if (value === undefined) return randomUUID(); // Older clients remain compatible.
  if (typeof value !== "string" || !/^[a-zA-Z0-9-]{8,100}$/.test(value)) throw new FeynmanRequestError("无效请求编号");
  return value;
}
export function withFeynmanSession<T>(sessionId: string, action: () => Promise<T>): Promise<T> {
  return fileLock.run(`feynman-operation:${sessionId}`, action);
}
export async function getSessionByRequest(requestId: string) {
  const session = (await readFeynmanSessions()).find(item => item.requestId === requestId);
  return session ? normalizeFeynmanSession(session) : null;
}
export async function latestOpenSession(lessonSlug?: string) {
  const sessions = (await readFeynmanSessions()).filter(session => session.endedAt === null && session.messages.length > 0 && (!lessonSlug || session.lessonSlug === lessonSlug));
  const latest = sessions.sort((a, b) => b.startedAt - a.startedAt)[0];
  return latest ? normalizeFeynmanSession(latest) : null;
}
function normalizeFeynmanSession(session: FeynmanSession): FeynmanSession {
  return {
    ...session,
    ...(hasFailedFeynmanEvaluation(session)
      ? { evalSnapshot: undefined, goldenEggDraft: undefined }
      : {}),
    messages: session.messages.map((message) => ({
      ...message,
      content: message.role === "pet"
        ? stripFeynmanReasoning(message.content)
        : message.content,
    })),
  };
}

/** 获取宠物身份：未领养时使用占位 */
export async function resolvePetIdentity(): Promise<{
  petName: string;
  petPersonality: Personality;
  isHatched: boolean;
}> {
  const pet = await readPetState();
  if (pet) {
    return {
      petName: pet.hatchInfo.name,
      petPersonality: pet.hatchInfo.personality,
      isHatched: true,
    };
  }
  return {
    petName: PET_NAME_PLACEHOLDER,
    petPersonality: "curious",
    isHatched: false,
  };
}

export async function createSession(args: {
  lessonSlug: string;
  knowledgePoint?: string;
  petName: string;
  petPersonality: Personality;
  requestId?: string;
  messages?: PetMessage[];
  openingSegments?: Array<{ id: string; preview: string }>;
  lessonTitle?: string;
}): Promise<FeynmanSession> {
  const session: FeynmanSession = {
    id: randomUUID(),
    lessonSlug: args.lessonSlug,
    knowledgePoint: args.knowledgePoint,
    petName: args.petName,
    petPersonality: args.petPersonality,
    startedAt: Date.now(),
    endedAt: null,
    messages: args.messages || [],
    requestId: args.requestId,
    openingSegments: args.openingSegments,
    lessonTitle: args.lessonTitle,
  };
  await fileLock.run("feynman-sessions", async () => {
    const sessions = await readFeynmanSessions();
    await writeFeynmanSessions([...sessions, session]);
  });
  return session;
}

export async function getSession(sessionId: string): Promise<FeynmanSession | null> {
  const sessions = await readFeynmanSessions();
  const session = sessions.find((s) => s.id === sessionId) ?? null;
  return session ? normalizeFeynmanSession(session) : null;
}

export async function appendMessage(
  sessionId: string,
  userMessage: PetMessage,
  petMessage: PetMessage
): Promise<FeynmanSession | null> {
  return fileLock.run("feynman-sessions", async () => {
    const sessions = await readFeynmanSessions();
    const idx = sessions.findIndex((s) => s.id === sessionId);
    if (idx === -1) return null;
    const session = sessions[idx];
    if (session.endedAt !== null) {
      throw new Error(`Session ${sessionId} already ended`);
    }
    if (session.evalSnapshot && !hasFailedFeynmanEvaluation(session)) throw new FeynmanRequestError("已评价，不能继续对话", 409);
    const updated: FeynmanSession = {
      ...session,
      messages: [
        ...session.messages.map((message) => ({
          ...message,
          content: message.role === "pet"
            ? stripFeynmanReasoning(message.content)
            : message.content,
        })),
        {
          ...userMessage,
          content: userMessage.content,
        },
        {
          ...petMessage,
          content: stripFeynmanReasoning(petMessage.content),
        },
      ],
    };
    sessions[idx] = updated;
    await writeFeynmanSessions(sessions);
    return updated;
  });
}

export async function saveEvalSnapshot(
  sessionId: string,
  evalSnapshot: EvalEvidence,
  goldenEggDraft: GoldenEggDraft
): Promise<FeynmanSession | null> {
  return fileLock.run("feynman-sessions", async () => {
    const sessions = await readFeynmanSessions();
    const idx = sessions.findIndex((s) => s.id === sessionId);
    if (idx === -1) return null;
    const session = sessions[idx];
    sessions[idx] = { ...session, evalSnapshot, goldenEggDraft };
    await writeFeynmanSessions(sessions);
    return sessions[idx];
  });
}

export async function endSession(sessionId: string): Promise<FeynmanSession | null> {
  return fileLock.run("feynman-sessions", async () => {
    const sessions = await readFeynmanSessions();
    const idx = sessions.findIndex((s) => s.id === sessionId);
    if (idx === -1) return null;
    const session = sessions[idx];
    if (session.endedAt !== null) return session;  // 幂等
    sessions[idx] = { ...session, endedAt: Date.now() };
    await writeFeynmanSessions(sessions);
    return sessions[idx];
  });
}

/** 追加一次对话回合到 markdown 日志（仅当有宠物时）
 *  FIX-8: Markdown 写入失败不抛错；只 warn，不影响 JSON 已保存的会话
 */
export async function persistDialogueTurn(args: {
  petName: string;
  sessionId: string;
  lessonSlug: string;
  lessonTitle: string;
  userMessage: PetMessage;
  petMessage: PetMessage;
  evalSnapshot?: EvalEvidence;
  goldenEggDraft?: GoldenEggDraft;
}): Promise<void> {
  // 跳过"学习伙伴"占位的日志（无宠物时无需 markdown 日志）
  if (args.petName === PET_NAME_PLACEHOLDER) return;

  const pet = await readPetState();
  if (!pet) return;

  try {
    await appendDialogueTurn(args);
  } catch (err) {
    // Markdown 失败只 warn；JSON 已成功持久化，不让核心会话失败
    console.warn(
      `[pet-dialogue] markdown write failed (session=${args.sessionId}):`,
      err instanceof Error ? err.message : err
    );
  }
}

/** 创建宠物对话日志（领养时调用） */
export async function initPetDialogueLog(args: {
  petName: string;
  species: string;
  personality: string;
  hatchedAt: number;
}): Promise<void> {
  await createDialogueLog(args);
}
