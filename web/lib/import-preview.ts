export interface ImportSection { id: string; title: string; start: number; end: number }
export interface ImportPreview { id: string; filename: string; kbName: string; content: string; sections: ImportSection[]; warnings: string[]; createdAt: number; note?: { linkId: string; versionId: string; purpose: string; relative: string } }

export function findImportSections(content: string): ImportSection[] {
  const headings: Array<{ title: string; start: number; depth: number }> = [];
  let offset = 0, fence = "";
  for (const line of content.split(/(?<=\n)/)) {
    const code = line.match(/^\s*(`{3,}|~{3,})/);
    if (code) { if (!fence) fence = code[1][0]; else if (fence === code[1][0]) fence = ""; }
    const heading = !fence && line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) headings.push({ title: heading[2], start: offset, depth: heading[1].length });
    offset += line.length;
  }
  return headings.slice(0, 200).map((heading, index) => ({ id: String(index), title: heading.title, start: heading.start, end: headings.slice(index + 1).find(next => next.depth <= heading.depth)?.start ?? content.length }));
}

export function selectedImportText(preview: ImportPreview, ids: string[]): string {
  if (!Array.isArray(ids) || !ids.length || ids.some(id => typeof id !== "string")) throw new Error("请选择正文或章节");
  if (ids.includes("all")) { if (ids.length !== 1) throw new Error("全文不能与章节同时选择"); return preview.content; }
  const sections = ids.map(id => { const item = preview.sections.find(section => section.id === id); if (!item) throw new Error("章节不存在"); return item; }).sort((a, b) => a.start - b.start || b.end - a.end);
  let lastEnd = -1;
  return sections.filter(section => { if (section.start < lastEnd) return false; lastEnd = section.end; return true; }).map(section => preview.content.slice(section.start, section.end).trim()).join("\n\n");
}
