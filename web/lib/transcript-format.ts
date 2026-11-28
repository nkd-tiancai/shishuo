import type { ChatMessage } from "./types";

export function parseTranscript(content: string): ChatMessage[] {
  const header = /^\*\*\[([^\]\n]+)\]\*\* [（(]([^\n)）]+)[)）]\s*\r?\n/gm;
  const matches = [...content.matchAll(header)];
  return matches.map((m, i) => {
    const body = content.slice(m.index! + m[0].length, matches[i + 1]?.index ?? content.length);
    const speaker = body.match(/^<!-- socratopia-speaker:([a-zA-Z0-9-]{1,80}) -->\r?\n/);
    let text = body.slice(speaker?.[0].length || 0);
    const encoded = text.startsWith('<!-- socratopia-text:encoded -->\n');
    if (encoded) text = text.slice('<!-- socratopia-text:encoded -->\n'.length);
    const escaped = text.startsWith('<!-- socratopia-text:escaped -->\n');
    if (escaped) text = text.slice('<!-- socratopia-text:escaped -->\n'.length);
    text = text.replace(/\n+## \d{4}[-/]\d[\s\S]*$/, '')
      .replace(/^<!-- socratopia-(?:turn|course|backup):[\s\S]*$/m, '').trim();
    if (escaped) text = text.replace(/^\\(?=\\|\*\*\[|<!-- socratopia-|## \d)/gm, '');
    if (encoded) text = text.replace(/^\\(?=\*\*\[|## \d)/gm, '').replace(/<\\!-- socratopia-/g, '<!-- socratopia-').replace(/\\\\/g, '\\');
    return ({
    role: m[1],
    ...(speaker ? { speakerId: speaker[1] } : {}),
    timestamp: Date.parse(m[2]) || 0,
    content: text,
  }); }).filter(m => m.content);
}

function sameMessage(a: ChatMessage, b: ChatMessage) {
  return a.role === b.role && a.content === b.content;
}

// Remove only proven cumulative snapshot prefixes, never repeated individual remarks.
export function deduplicateLegacyTranscript(content: string): { content: string; removed: number } {
  const sections = content.replace(/\r\n/g, "\n").split(/\n(?=## \d{4}[-/]\d)/);
  let previous: ChatMessage[] = [];
  let removed = 0;
  const output: string[] = [];
  for (const section of sections) {
    const current = parseTranscript(section);
    if (!current.length || section.includes("<!-- socratopia-turn:")) {
      output.push(section);
      previous = [];
      continue;
    }
    if (previous.length >= 2 && current.length >= previous.length && previous.every((m, i) => sameMessage(m, current[i]))) {
      removed += previous.length;
      const headers = [...section.matchAll(/^\*\*\[[^\]\n]+\]\*\* [（(][^\n)）]+[)）]\s*\n/gm)];
      if (current.length > previous.length) {
        output.push(section.slice(0, headers[0].index) + section.slice(headers[previous.length].index));
      }
    } else {
      output.push(section);
    }
    previous = current;
  }
  return { content: removed ? output.join("\n").trimEnd() + "\n" : content, removed };
}

export function renderTurn(id: string, messages: ChatMessage[]): string {
  const date = new Date(messages[0].timestamp).toISOString();
  const protectedText = messages.some(m => !!m.speakerId);
  const body = (text: string) => protectedText ? '<!-- socratopia-text:encoded -->\n' + text.trim().replace(/\\/g, '\\\\').replace(/<!-- socratopia-/g, '<\\!-- socratopia-').replace(/^(?=\*\*\[|## \d)/gm, '\\') : text.trim();
  return `\n\n## ${date.slice(0, 10)} ${date.slice(11, 19)} UTC\n\n<!-- socratopia-turn:${id} -->\n\n` +
    messages.map(m => `**[${m.role}]** (${new Date(m.timestamp).toISOString()})\n${m.speakerId && /^[a-zA-Z0-9-]{1,80}$/.test(m.speakerId) ? `<!-- socratopia-speaker:${m.speakerId} -->\n` : ""}${body(m.content)}\n`).join("\n");
}
