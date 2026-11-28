import fs from "fs/promises";
import path from "path";
import { createHash, randomUUID } from "crypto";
import { pathOrThrow } from "./env";
import { fileLock, readJsonFile, writeJsonFile } from "./server-storage";
import { parseDialogue } from "./dialogue";
import { stripModelReasoning } from "./model-output";
import { parseTranscript, deduplicateLegacyTranscript, renderTurn } from "./transcript-format";
import type { ChatMessage } from "./types";
import { getRoster, listCharacters, type DesktopCharacter } from "./desktop-characters";
import { parseCharacterDialogue } from "./character-dialogue";

export interface ConversationScene { mode: "group" | "private"; targetCharacter?: string; chatMode?: "normal" | "explicit" }
export interface ConversationRequest extends ConversationScene { requestId: string; message: string }
export class ConversationError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
const characters = ["主讲教师", "助教", "同学甲", "同学乙"];
function transcriptFile(scene: ConversationScene) {
  if (!["group", "private"].includes(scene.mode) || !["normal", "explicit"].includes(scene.chatMode || "normal")) throw new ConversationError("无效聊天场景");
  if (scene.mode === "private" && !(process.env.SOCRATOPIA_DESKTOP === "1" ? /^[a-zA-Z0-9-]{1,80}$/.test(scene.targetCharacter || "") : characters.includes(scene.targetCharacter || ""))) throw new ConversationError("无效的私聊角色");
  const name = scene.mode === "group" ? "wechat_group.md" : `private_${scene.targetCharacter}${scene.chatMode === "explicit" ? "(2)" : ""}.md`;
  return path.join(pathOrThrow("teacherDir"), name);
}
async function readText(file: string) {
  try { return await fs.readFile(file, "utf8"); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return ""; throw error; }
}
export async function readConversation(scene: ConversationScene) {
  const text = await readText(transcriptFile(scene));
  return { messages: parseTranscript(deduplicateLegacyTranscript(text).content) };
}
export function conversationReply(reply: string, scene: ConversationScene): ChatMessage[] {
  const clean = stripModelReasoning(reply).trim();
  if (!clean) throw new ConversationError("模型没有返回有效正文，请重试", 502);
  const messages = parseDialogue(clean, scene.mode === "private" ? scene.targetCharacter! : "主讲教师")
    .filter(m => characters.includes(m.role) && (scene.mode !== "private" || m.role === scene.targetCharacter))
    .filter(m => m.content.trim());
  if (!messages.length) throw new ConversationError("模型没有返回有效角色回复，请重试", 502);
  return messages;
}
export async function saveConversationTurn(input: ConversationRequest, generate: (history: ChatMessage[], roster?: DesktopCharacter[]) => Promise<string>) {
  const file = transcriptFile(input);
  if (!/^[a-zA-Z0-9-]{8,100}$/.test(input.requestId)) throw new ConversationError("缺少有效的请求标识");
  if (typeof input.message !== "string" || !input.message.trim() || input.message.length > 40000) throw new ConversationError("消息为空或过长");
  const fingerprint = createHash("sha256").update(JSON.stringify([file, input.message.trim()])).digest("hex");
  const taskFile = path.join(pathOrThrow("webDataDir"), "conversation-turns", `${input.requestId}.json`);
  // Keep a generated turn before updating Markdown so a failed transcript write
  // can recover without another model call.
  return fileLock.run(taskFile, () => fileLock.run(file, async () => {
    const original = await readText(file);
    let task = await readJsonFile<{ fingerprint: string; messages: ChatMessage[] } | null>(taskFile, null);
    const replayed = !!task;
    if (task && task.fingerprint !== fingerprint) throw new ConversationError("重试内容或场景与原请求不一致", 409);
    if (!task) {
      const history = parseTranscript(deduplicateLegacyTranscript(original).content);
      const timestamp = Date.now();
      let roster: DesktopCharacter[] | undefined;
      if (process.env.SOCRATOPIA_DESKTOP === "1") {
        roster = input.mode === "group" ? await getRoster('group') : (await listCharacters()).filter(c => c.id === input.targetCharacter);
        if (!roster.length) throw new ConversationError('角色已删除或不存在；旧记录仍保留');
      }
      const reply = await generate(history, roster);
      const replies = roster ? parseCharacterDialogue(reply, roster) : conversationReply(reply, input);
      task = { fingerprint, messages: [{ role: "user", content: input.message.trim(), timestamp }, ...replies] };
      await writeJsonFile(taskFile, task);
    }
    const marker = `<!-- socratopia-turn:${input.requestId} -->`;
    if (!original.includes(marker)) {
      await fs.mkdir(path.dirname(file), { recursive: true });
      const temporary = `${file}.tmp.${randomUUID()}`;
      try {
        await fs.writeFile(temporary, original + renderTurn(input.requestId, task.messages), "utf8");
        if (await readText(file) !== original) throw new ConversationError("对话记录被另一程序更新，请重试", 409);
        await fs.rename(temporary, file);
      } finally { await fs.unlink(temporary).catch(() => {}); }
    }
    return { ...await readConversation(input), lastTurn: task.messages, requestId: input.requestId, saved: true, replayed };
  }));
}
