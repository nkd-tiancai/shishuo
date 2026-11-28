// Normalize model-style delimiters without rewriting code or escaped literals.
export function normalizeMath(markdown: string): string {
  return markdown.replace(
    /(^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\2[^\n]*(?:\n|$))|(`+)([^\n]*?)\3|\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]/gm,
    (match, fence, _marker, ticks, _code, inline, display) => {
      if (fence || ticks) return match;
      if (inline !== undefined) return `$${inline.trim()}$`;
      return `\n\n$$\n${display.trim()}\n$$\n\n`;
    },
  );
}
