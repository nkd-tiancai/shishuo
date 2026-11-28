import fs from "fs/promises";
import path from "path";
import { pathOrThrow, IS_ELECTRON } from "./env";
import { selectTextbookSection } from "./textbook-selection";

async function ensureDir(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
}

export async function readMarkdownFile(relativePath: string): Promise<string> {
  const fullPath = path.join(pathOrThrow("tutoringRoot"), relativePath);
  try { return await fs.readFile(fullPath, "utf-8"); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return ""; throw error; }
}

export async function readAllTeacherFiles(): Promise<Record<string, string>> {
  const teacherDir = path.join(pathOrThrow("tutoringRoot"), "teacher");
  const result: Record<string, string> = {};

  try {
    const entries = await fs.readdir(teacherDir);
    const mdFiles = entries.filter((f) => f.endsWith(".md") || f.endsWith(".json"));
    for (const file of mdFiles) {
      const content = await fs.readFile(path.join(teacherDir, file), "utf-8");
      result[file] = content;
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    // Directory doesn't exist yet (fresh Electron install) — return empty
    if (IS_ELECTRON) await ensureDir(teacherDir);
  }
  return result;
}

export async function readTeacherFiles(names: string[]): Promise<Record<string, string>> {
  const dir = path.join(pathOrThrow("tutoringRoot"), "teacher");
  const entries = await Promise.all(names.map(async name => {
    if (path.basename(name) !== name) throw new Error("Invalid teacher filename");
    try { return [name, await fs.readFile(path.join(dir, name), "utf8")] as const; }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [name, ""] as const;
      throw error;
    }
  }));
  return Object.fromEntries(entries);
}

export async function readTextbookChapter(fileName: string, section?: string | string[]): Promise<string> {
  if (Array.isArray(section)) {
    const parts = await Promise.all(section.map(marker => readTextbookChapter(fileName, marker)));
    return parts.every(Boolean) ? parts.join("\n\n") : "";
  }
  const content = await readMarkdownFile(`markdown/${fileName}`);
  if (!section) return content;
  return selectTextbookSection(content, section);
}

export async function appendToMarkdownFile(
  relativePath: string,
  content: string
): Promise<void> {
  const fullPath = path.join(pathOrThrow("tutoringRoot"), relativePath);
  await ensureDir(path.dirname(fullPath));
  await fs.appendFile(fullPath, content, "utf-8");
}

// WARNING: This function uses fs.writeFile which truncates and overwrites
// Use only for files you expect to fully rewrite. For the 辅导/ folder,
// prefer appendToMarkdownFile to stay append-only.
export async function updateFileSection(
  relativePath: string,
  sectionHeader: string,
  newContent: string
): Promise<void> {
  const fullPath = path.join(pathOrThrow("tutoringRoot"), relativePath);
  const content = await fs.readFile(fullPath, "utf-8");
  const lines = content.split("\n");

  const sectionIdx = lines.findIndex((l) => l.trim() === sectionHeader);
  if (sectionIdx === -1) {
    await fs.appendFile(fullPath, `\n${sectionHeader}\n${newContent}\n`, "utf-8");
    return;
  }

  const nextSectionIdx = lines.findIndex(
    (l, i) => i > sectionIdx && /^## /.test(l)
  );
  const endIdx = nextSectionIdx === -1 ? lines.length : nextSectionIdx;

  const before = lines.slice(0, sectionIdx + 1);
  const after = lines.slice(endIdx);
  const newLines = [...before, ...newContent.split("\n"), ...after];
  await fs.writeFile(fullPath, newLines.join("\n"), "utf-8");
}
