import type { ChatMessage } from "./types";

const classroomSpeakers = ["主讲教师", "助教", "同学甲", "同学乙"];

export function displayDialogue(messages: ChatMessage[], fallback: string): ChatMessage[] {
  let speaker = fallback;
  return messages.map(message => {
    if (message.role === "user" || message.role === "system") {
      speaker = fallback;
      return message;
    }
    if (message.speakerId || classroomSpeakers.includes(message.role) || message.role === fallback) {
      speaker = message.role;
      return message;
    }
    // Repair old heading-as-speaker records for display without rewriting history or indices.
    return { ...message, role: speaker, content: `**${message.role}**：\n\n${message.content}` };
  });
}

export function parseDialogue(reply: string, fallback: string): ChatMessage[] {
  // Only speaker headers start a message; formula/code lines stay with their speaker.
  const header = /^(?:\*\*\[?([^\]\n*:：]{1,30})\]?(?:\*\*\s*[:：]|[:：]\*\*)|\[([^\]\n]{1,30})\]\s*[:：])\s*/gm;
  const speakers = new Set([...classroomSpeakers, fallback, "user", "system"]);
  const matches = [...reply.matchAll(header)].filter(match => speakers.has((match[1] || match[2]).trim()));
  if (!matches.length) return [{ role: fallback, content: reply.trim(), timestamp: Date.now() }];
  const messages: ChatMessage[] = [];
  if (reply.slice(0, matches[0].index).trim()) {
    messages.push({ role: fallback, content: reply.slice(0, matches[0].index).trim(), timestamp: Date.now() });
  }
  for (let i = 0; i < matches.length; i++) {
    const match = matches[i];
    const role = (match[1] || match[2]).trim();
    const content = reply.slice(match.index! + match[0].length, matches[i + 1]?.index ?? reply.length).trim();
    if (content && !/^(user|system)$/i.test(role)) messages.push({ role, content, timestamp: Date.now() });
  }
  return messages;
}

export function formatHistory(messages: ChatMessage[], maxChars = 16000): string {
  const selected: string[] = [];
  let length = 0;
  for (const message of messages.filter(m => m.role !== "system").slice(-80).reverse()) {
    const text = `[${message.speakerId || message.role}]: ${message.content}`;
    if (length + text.length > maxChars && selected.length) break;
    selected.unshift(text.slice(-maxChars));
    length += text.length;
  }
  return selected.join("\n\n");
}
