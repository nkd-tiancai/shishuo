const THINK_BLOCK_RE = /<\s*(?:think|analysis|reasoning)\b[^>]*>[\s\S]*?<\s*\/\s*(?:think|analysis|reasoning)\s*>/gi;
const THINK_OPEN_TO_END_RE = /<\s*(?:think|analysis|reasoning)\b[^>]*>[\s\S]*$/gi;
const HTML_THINK_BLOCK_RE = /&lt;\s*(?:think|analysis|reasoning)\b[^&]*&gt;[\s\S]*?&lt;\s*\/\s*(?:think|analysis|reasoning)\s*&gt;/gi;
const HTML_THINK_OPEN_TO_END_RE = /&lt;\s*(?:think|analysis|reasoning)\b[^&]*&gt;[\s\S]*$/gi;
const THINK_TAG_RE = /<\s*\/?\s*(?:think|analysis|reasoning)\b[^>]*>/gi;
const HTML_THINK_TAG_RE = /&lt;\s*\/?\s*(?:think|analysis|reasoning)\b[^&]*&gt;/gi;
const THINK_MARK_RE = /<\|?(?:begin|end)[_\s▁-]*of[_\s▁-]*(?:thinking|thought|reasoning)\|?>/gi;

const META_REASONING_RE = [
  /\bthe user is asking\b/i,
  /\bthe user wants\b/i,
  /\bi need to (?:respond|answer|explain|write|craft|frame)\b/i,
  /\b(?:let me|i should) (?:think|respond|answer|write|craft|structure)\b/i,
  /\bthe prompt\b/i,
  /\bsystem prompt\b/i,
  /(?:用户|当前用户).{0,18}(?:在问|想知道|要求我|需要我)/,
  /(?:让我|我需要).{0,18}(?:想想|回答|解释|组织)/,
];

const SPEAKER_HEADER_RE = /^\s*(?:\*\*\s*\[?[^\]\n:*]{1,40}\]?\s*\*\*|\[[^\]\n]{1,40}\])\s*[:：]/;

function stripUnwrappedLeadingReasoning(content: string): string {
  const trimmed = content.trim();
  if (!trimmed) return "";

  const lines = trimmed.split(/\r?\n/);
  const firstNonEmpty = lines.findIndex((line) => line.trim());
  if (firstNonEmpty < 0) return "";
  const markerLine = lines.findIndex((line) => META_REASONING_RE.some((pattern) => pattern.test(line)));
  if (markerLine < firstNonEmpty || markerLine > firstNonEmpty + 1) return trimmed;

  const answerLine = lines.findIndex((line, index) => {
    if (index <= markerLine || !line.trim()) return false;
    const text = line.trim();
    return SPEAKER_HEADER_RE.test(text)
      || (/[^\x00-\x7F]/.test(text) && !META_REASONING_RE.some((pattern) => pattern.test(text)));
  });

  return answerLine >= 0 ? lines.slice(answerLine).join("\n").trim() : trimmed;
}

export function stripModelReasoning(content: string): string {
  if (!content) return "";
  return stripUnwrappedLeadingReasoning(
    content
      .replace(HTML_THINK_BLOCK_RE, "")
      .replace(HTML_THINK_OPEN_TO_END_RE, "")
      .replace(THINK_BLOCK_RE, "")
      .replace(THINK_OPEN_TO_END_RE, "")
      .replace(HTML_THINK_TAG_RE, "")
      .replace(THINK_TAG_RE, "")
      .replace(THINK_MARK_RE, "")
  );
}
