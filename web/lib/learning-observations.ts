import path from "path";
import { createHash } from "crypto";
import { pathOrThrow } from "./env";
import { getConcept } from "./knowledge-index";
import { fileLock, readJsonFile, writeJsonFile } from "./server-storage";
import type { ChatMessage } from "./types";

export interface LearningObservation {
  id: string; requestId: string; conceptSlug: string; topic: string; messageIndex: number; messageCount: number; createdAt: number;
  userQuote: string; previousPrompt: string; teacherQuote: string;
  misconceptionStatus: "none" | "pending" | "confirmed" | "dismissed" | "resolved";
  practiceReady: boolean; practiceSkipped: boolean;
}
export class ObservationError extends Error { constructor(message: string, public status = 400) { super(message); } }
const location = () => path.join(pathOrThrow("webDataDir"), "learning-observations.json");
export async function listObservations(conceptSlug?: string): Promise<LearningObservation[]> {
  const rows = await readJsonFile<LearningObservation[]>(location(), []);
  if (!Array.isArray(rows) || rows.some(row => !row || typeof row.id !== "string" || typeof row.conceptSlug !== "string" || typeof row.userQuote !== "string" || typeof row.teacherQuote !== "string" || !Number.isSafeInteger(row.messageIndex) || !["none", "pending", "confirmed", "dismissed", "resolved"].includes(row.misconceptionStatus))) throw new Error("课堂观察记录损坏");
  return rows.filter(row => !conceptSlug || row.conceptSlug === conceptSlug);
}
export async function observeSavedTurn(conceptSlug: string, requestId: string, saved: { messages: ChatMessage[]; lastTurn: ChatMessage[] }, teacherId?: string) {
  const concept = getConcept(conceptSlug);
  if (!concept || typeof requestId !== "string" || !/^[a-zA-Z0-9-]{8,100}$/.test(requestId)) throw new ObservationError("无效课程或轮次");
  const user = saved.lastTurn[0], messageIndex = saved.messages.length - saved.lastTurn.length;
  if (user?.role !== "user" || saved.messages[messageIndex]?.content !== user.content) throw new ObservationError("观察必须绑定已保存的真实轮次", 409);
  const isTeacher = (message: ChatMessage) => teacherId ? message.speakerId === teacherId : [concept.professor, "主讲教师", "助教"].includes(message.role);
  const teachers = saved.lastTurn.slice(1).filter(isTeacher);
  const correction = teachers.find(message => /这里有个误区|需要纠正|这(?:个|里).*不(?:完全)?正确|这个理解不准确|不能这样推断/.test(message.content));
  const practiceReady = teachers.some(message => message.content.includes("可以做一道随堂练习")) && !saved.lastTurn.slice(1).some(message => /[?？]/.test(message.content));
  if (!correction && !practiceReady) return null;
  const id = createHash("sha256").update(`${conceptSlug}:${requestId}`).digest("hex");
  return fileLock.run(location(), async () => {
    const rows = await listObservations(), existing = rows.find(row => row.id === id);
    if (existing) return existing;
    const observation: LearningObservation = { id, requestId, conceptSlug, topic: concept.title, messageIndex, messageCount: saved.messages.length, createdAt: Date.now(), userQuote: user.content,
      previousPrompt: [...saved.messages.slice(0, messageIndex)].reverse().find(isTeacher)?.content || "",
      teacherQuote: correction?.content || teachers.at(-1)?.content || "", misconceptionStatus: correction ? "pending" : "none", practiceReady, practiceSkipped: false };
    await writeJsonFile(location(), [...rows, observation]);
    return observation;
  });
}
export async function changeObservation(id: string, action: string) {
  return fileLock.run(location(), async () => {
    const rows = await listObservations(), item = rows.find(row => row.id === id);
    if (!item) throw new ObservationError("课堂观察不存在", 404);
    if (action === "skip-practice") item.practiceSkipped = true;
    else {
      const target = { confirm: "confirmed", dismiss: "dismissed", resolve: "resolved" }[action] as LearningObservation["misconceptionStatus"] | undefined;
      if (!target || item.misconceptionStatus === "none") throw new ObservationError("无效确认操作");
      if (item.misconceptionStatus !== target) {
        if (action === "confirm" && item.misconceptionStatus !== "pending") throw new ObservationError("候选状态已变化，请刷新", 409);
        if (action === "resolve" && item.misconceptionStatus !== "confirmed") throw new ObservationError("请先确认确有这个理解问题", 409);
        item.misconceptionStatus = target;
      }
    }
    await writeJsonFile(location(), rows);
    return item;
  });
}
export async function practiceFocus(id: string, conceptSlug: string) {
  const item = (await listObservations(conceptSlug)).find(row => row.id === id);
  if (!item || item.misconceptionStatus !== "confirmed") throw new ObservationError("只对本课已确认、尚未解决的问题建立回练", 409);
  return { id: item.id, topic: item.topic, previousPrompt: item.previousPrompt, userQuote: item.userQuote, teacherQuote: item.teacherQuote };
}
