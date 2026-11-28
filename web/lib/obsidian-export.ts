import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { pathOrThrow } from "./env";
import { DEFAULT_VAULT, OUTPUT_RELATIVE } from "./obsidian-paths";
import { vaultConfig, checkedVaultPath, noteHash, NoteError } from "./obsidian-store";
import { fileLock, readJsonFile, writeJsonFile } from "./server-storage";

export interface GeneratedDocument { kind: "course" | "classroom" | "practice"; id: string; conceptSlug: string; title: string; content: string }
export interface ExportApproval { relative: string; hash: string }
export interface ExportReceipt { kind: GeneratedDocument["kind"]; id: string; conceptSlug: string; title: string; relative: string; hash: string; exportedAt: number }
export type ExportResult = { state: "written" | "unchanged"; relative: string; hash: string } | { state: "conflict"; relative: string; current: string; proposed: string; approval: ExportApproval };
const receiptsDir = () => path.join(pathOrThrow("webDataDir"), "obsidian-exports");
function outputRelative(relative: string) {
  if (!relative.startsWith(OUTPUT_RELATIVE + "/") || !/^(course|classroom|practice)-[a-f0-9]{16}-[a-f0-9]{16}(?:-revision-[a-f0-9]{8})?\.md$/.test(relative.slice(OUTPUT_RELATIVE.length + 1))) throw new NoteError("导出路径不属于约定输出文件", 403);
  return relative;
}
async function ensureOutputDirectory() {
  const config = await vaultConfig();
  if (!config.enabled) throw new NoteError("请先确认并启用 Obsidian 连接", 403);
  const root = path.resolve(requireConfiguredVault()), stat = await fs.lstat(root);
  const actual = await fs.realpath(root);
  if (!stat.isDirectory() || stat.isSymbolicLink() || (process.platform === "win32" ? actual.toLowerCase() !== root.toLowerCase() : actual !== root)) throw new NoteError("库根目录不能通过符号链接跳转", 403);
  let relative = "";
  for (const part of OUTPUT_RELATIVE.split("/")) {
    relative = relative ? `${relative}/${part}` : part;
    try { await fs.mkdir(path.join(root, relative)); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
    const file = await checkedVaultPath(relative);
    if (!(await fs.stat(file)).isDirectory()) throw new NoteError("输出路径不是目录", 409);
  }
}
async function readOutput(relative: string) {
  outputRelative(relative);
  try {
    const file = await checkedVaultPath(relative), stat = await fs.stat(file);
    if (!stat.isFile() || stat.size > 8 * 1024 * 1024) throw new NoteError("输出文件异常，已停止访问", 409);
    return await fs.readFile(file, "utf8");
  } catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
}
export async function listExports(conceptSlug?: string): Promise<ExportReceipt[]> {
  let files: string[];
  try { files = await fs.readdir(receiptsDir()); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return []; throw error; }
  const rows: ExportReceipt[] = [];
  for (const name of files.filter(name => /^[a-f0-9]{64}\.json$/.test(name))) {
    const row = await readJsonFile<ExportReceipt | null>(path.join(receiptsDir(), name), null);
    if (!row || typeof row.hash !== "string" || typeof row.conceptSlug !== "string") throw new Error("导出索引损坏");
    outputRelative(row.relative);
    if (!conceptSlug || row.conceptSlug === conceptSlug) rows.push(row);
  }
  return rows;
}
export async function publishGenerated(document: GeneratedDocument, approval?: ExportApproval): Promise<ExportResult> {
  if (!["course", "classroom", "practice"].includes(document.kind) || typeof document.id !== "string" || !document.id || typeof document.content !== "string" || !document.content.trim() || Buffer.byteLength(document.content) > 8 * 1024 * 1024) throw new NoteError("导出内容无效或过大");
  const identity = noteHash(`${document.kind}:${document.id}`), hash = noteHash(document.content);
  const manifest = path.join(receiptsDir(), `${identity}.json`);
  return fileLock.run(manifest, async () => {
    await ensureOutputDirectory();
    const previous = await readJsonFile<ExportReceipt | null>(manifest, null);
    let revision = "";
    const conflict = (relative: string, current: string | null): ExportResult => ({ state: "conflict", relative, current: current ?? "（原文件已删除或移动）", proposed: document.content, approval: { relative, hash: current === null ? "missing" : noteHash(current) } });
    if (previous) {
      const current = await readOutput(previous.relative);
      if (current === null || noteHash(current) !== previous.hash) {
        const currentHash = current === null ? "missing" : noteHash(current);
        if (approval?.relative !== previous.relative || approval.hash !== currentHash) return conflict(previous.relative, current);
        revision = `-revision-${noteHash(currentHash).slice(0, 8)}`;
      } else if (previous.hash === hash) return { state: "unchanged", relative: previous.relative, hash };
    }
    let relative = `${OUTPUT_RELATIVE}/${document.kind}-${identity.slice(0, 16)}-${hash.slice(0, 16)}${revision}.md`;
    let current = await readOutput(relative);
    if (current !== null && current !== document.content) {
      if (approval?.relative !== relative || approval.hash !== noteHash(current)) return conflict(relative, current);
      relative = `${OUTPUT_RELATIVE}/${document.kind}-${identity.slice(0, 16)}-${hash.slice(0, 16)}-revision-${noteHash(noteHash(current)).slice(0, 8)}.md`;
      current = await readOutput(relative);
      if (current !== null && current !== document.content) return conflict(relative, current);
    }
    if (current === null) {
      const directory = await checkedVaultPath(OUTPUT_RELATIVE);
      const temporary = path.join(directory, `.export-${randomUUID()}.tmp`);
      try {
        await fs.writeFile(temporary, document.content, { encoding: "utf8", flag: "wx" });
        // Publishing an already-complete file with link() is atomic and cannot replace a user's file.
        try { await fs.link(temporary, path.join(directory, path.basename(relative))); }
        catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
          const raced = await readOutput(relative);
          if (raced !== document.content) return conflict(relative, raced);
        }
      } finally { await fs.unlink(temporary).catch(() => {}); }
    }
    const receipt: ExportReceipt = { kind: document.kind, id: document.id, conceptSlug: document.conceptSlug, title: document.title, relative, hash, exportedAt: Date.now() };
    await writeJsonFile(manifest, receipt);
    return { state: current === null ? "written" : "unchanged", relative, hash };
  });
}

function requireConfiguredVault(): string {
  if (!DEFAULT_VAULT) throw new Error("请先配置 OBSIDIAN_VAULT_ROOT");
  return DEFAULT_VAULT;
}
