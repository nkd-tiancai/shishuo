const THINK_BLOCK_RE = /<think\b[^>]*>[\s\S]*?<\/think>/gi;
const THINK_OPEN_TO_END_RE = /<think\b[^>]*>[\s\S]*$/gi;
const THINK_TAG_RE = /<\/?think\b[^>]*>/gi;
const END_THINKING_MARK_RE = /<\|?end[_\s▁-]*of[_\s▁-]*thinking\|?>/gi;
const END_THINKING_MARK_TEST_RE = /<\|?end[_\s▁-]*of[_\s▁-]*thinking\|?>/i;
const HTML_THINK_BLOCK_RE = /&lt;think(?:\s[^&]*)?&gt;[\s\S]*?&lt;\/think&gt;/gi;
const HTML_THINK_OPEN_TO_END_RE = /&lt;think(?:\s[^&]*)?&gt;[\s\S]*$/gi;
const HTML_THINK_TAG_RE = /&lt;\/?think(?:\s[^&]*)?&gt;/gi;

const LEAK_PATTERNS = [
  /\bthe user wants me\b/i,
  /\bi need to\b/i,
  /\bi should\b/i,
  /\blet me\b/i,
  /\bthe prompt\b/i,
  /\bsystem prompt\b/i,
  /\b教材 mentions\b/i,
];

function stripLeadingMetaReasoning(content: string): string {
  const trimmed = content.trim();
  const firstChinese = trimmed.search(/[\u4e00-\u9fff]/);
  const firstLeak = LEAK_PATTERNS
    .map((pattern) => {
      const match = trimmed.match(pattern);
      return match?.index ?? -1;
    })
    .filter((index) => index >= 0)
    .sort((a, b) => a - b)[0];

  if (firstLeak === undefined) return trimmed;
  if (firstChinese >= 0 && firstChinese < firstLeak) return trimmed;

  const lines = trimmed.split(/\r?\n/);
  const keepFrom = lines.findIndex((line) => {
    const text = line.trim();
    if (!text) return false;
    if (LEAK_PATTERNS.some((pattern) => pattern.test(text))) return false;
    return /[\u4e00-\u9fff]/.test(text) || /^(\*\*|[*（(])/.test(text);
  });

  return keepFrom > 0 ? lines.slice(keepFrom).join("\n").trim() : "";
}

export function stripFeynmanReasoning(content: string): string {
  return stripLeadingMetaReasoning(
    content
      .replace(HTML_THINK_BLOCK_RE, "")
      .replace(HTML_THINK_OPEN_TO_END_RE, "")
      .replace(HTML_THINK_TAG_RE, "")
      .replace(THINK_BLOCK_RE, "")
      .replace(THINK_OPEN_TO_END_RE, "")
      .replace(THINK_TAG_RE, "")
      .replace(END_THINKING_MARK_RE, "")
  ).trim();
}

export function hasFeynmanReasoningLeak(content: string): boolean {
  return /<\/?think\b/i.test(content)
    || /&lt;\/?think/i.test(content)
    || END_THINKING_MARK_TEST_RE.test(content)
    || LEAK_PATTERNS.some((pattern) => pattern.test(content));
}

export function finalizeFeynmanReply(content: string, fallback: string): string {
  const clean = stripFeynmanReasoning(content);
  if (!clean || hasFeynmanReasoningLeak(clean)) return fallback.trim();
  return clean;
}
