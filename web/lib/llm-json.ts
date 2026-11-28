export function extractJson<T>(reply: string, fallback: T): T {
  // Strip markdown code fences (LLM often ignores "no markdown" instruction)
  const stripped = reply
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  const m = stripped.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
  if (!m) {
    console.warn("[extractJson] No JSON-like structure found, raw reply:", reply.slice(0, 300));
    return fallback;
  }
  try {
    return JSON.parse(m[0]);
  } catch (e) {
    console.warn("[extractJson] JSON parse failed on snippet:", m[0].slice(0, 200), e);
    return fallback;
  }
}
