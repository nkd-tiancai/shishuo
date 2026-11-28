import type { ChatMessage } from './types';
import { stripModelReasoning } from './model-output';

export function parseCharacterDialogue(reply: string, roster: Array<{ id: string; name: string }>): ChatMessage[] {
  const clean = stripModelReasoning(reply).trim();
  const headers = [...clean.matchAll(/^\[([^\]\n]+)\]\s*[:：]\s*/gm)];
  if (!headers.length || clean.slice(0, headers[0].index).trim()) throw new Error('模型未按角色标识返回有效发言，请重试');
  return headers.map((header, index) => {
    const character = roster.find(item => item.id === header[1]);
    if (!character) throw new Error('模型返回了名单之外的角色，未保存该轮发言');
    const content = clean.slice(header.index! + header[0].length, headers[index + 1]?.index ?? clean.length).trim();
    if (!content) throw new Error('角色回复为空，请重试');
    return { speakerId: character.id, role: character.name, content, timestamp: Date.now() };
  });
}
