function headingKey(value: string) {
  return value.replace(/^(?:>\s*)+/, "").replace(/^#{1,6}\s+/, "").replace(/\{\.[^}]+\}/g, "").replace(/\*\*/g, "").replace(/^(\d+\.\d+)(?=[A-Za-z])/, "$1 ").trim().toLowerCase();
}

export function selectTextbookSection(content: string, section: string): string {
  const lines = content.split(/\r?\n/);
  const headings: Array<{ index: number; level: number; key: string; priority: number }> = [];
  let fence = "";
  lines.forEach((line, index) => {
    line = line.trim().replace(/^(?:>\s*)+/, "");
    const code = line.trim().match(/^(`{3,}|~{3,})/);
    if (code) { fence = fence ? "" : code[1][0]; return; }
    if (fence) return;
    const heading = line.trim().match(/^(#{1,6})\s+/);
    const numbered = line.match(/^(?:\*\*)?(\d+(?:\.\d+)+)(?:\*\*|\s|[A-Za-z])/);
    const key = headingKey(line);
    // OCR running headers end in a page number, unlike the chapter heading.
    if (!heading && /^\d[\d.]*\s+.*[A-Za-z].*\s\d+$/.test(key)) return;
    if (heading || numbered) headings.push({ index, level: heading ? heading[1].length : numbered![1].split(".").length, key,
      priority: heading ? 3 : /^\*\*\d[\d.]*/.test(line.trim()) ? 2 : 1 });
  });
  const target = headingKey(section);
  const exact = headings.filter(h => h.key === target || (h.key.startsWith(target) && /^[\s:：]/.test(h.key.slice(target.length))));
  let matches = exact;
  if (!matches.length) {
    const number = target.match(/^(\d+(?:\.\d+)*)(?:\s|$)/)?.[1];
    if (number) matches = headings.filter(h => h.key.startsWith(`${number} `));
  }
  if (!matches.length) {
    const words = target.replace(/^\d[\d.]*\s*/, "").split(/\s+/).filter(Boolean);
    matches = headings.filter(h => words.length && words.every(word => h.key.includes(word)));
  }
  if (!matches.length) return "";
  const priority = Math.max(...matches.map(h => h.priority));
  matches = matches.filter(h => h.priority === priority);
  // Ambiguous keywords and body mentions are not a reliable chapter reference.
  if (matches.length !== 1) return "";
  const selected = matches[0];
  const end = headings.find(h => h.index > selected.index && h.level <= selected.level && h.priority >= selected.priority)?.index ?? lines.length;
  return lines.slice(selected.index, end).join("\n");
}
