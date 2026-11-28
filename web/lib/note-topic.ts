import path from "path";
import { pathOrThrow } from "./env";
import { fileLock, readJsonFile, writeJsonFile } from "./server-storage";
import { listNoteLinks, noteHash, NoteError, associateNoteTopic, vaultConfig, assertNotePermission } from "./obsidian-store";
import { stageImport, readImportPreview, commitImport } from "./import-store";

export async function prepareNoteTopic(linkId: string, kbName: string) {
  if (!(await vaultConfig()).enabled) throw new NoteError("笔记连接已关闭", 403);
  const link = (await listNoteLinks()).find(link => link.id === linkId && link.active), version = link?.versions.at(-1);
  if (!link || !version) throw new NoteError("请先确认笔记片段", 404);
  await assertNotePermission(version.relative);
  const identity = noteHash(JSON.stringify([linkId, version.id, kbName]));
  const mapping = path.join(pathOrThrow("webDataDir"), "note-topics", `${identity}.json`);
  return fileLock.run(mapping, async () => {
    const saved = await readJsonFile<{ id: string } | null>(mapping, null);
    if (saved) return readImportPreview(saved.id);
    const preview = await stageImport(`note-${identity.slice(0, 16)}.md`, kbName, version.content, false, { linkId, versionId: version.id, purpose: version.purpose, relative: version.relative });
    await writeJsonFile(mapping, { id: preview.id });
    return preview;
  });
}
export async function confirmNoteTopic(id: string) {
  if (!(await vaultConfig()).enabled) throw new NoteError("笔记连接已关闭", 403);
  const preview = await readImportPreview(id);
  if (!preview.note) throw new NoteError("不是笔记主题预览");
  const link = (await listNoteLinks()).find(link => link.id === preview.note!.linkId && link.active);
  if (!link?.versions.some(version => version.id === preview.note!.versionId)) throw new NoteError("原笔记关联已撤回", 409);
  await assertNotePermission(preview.note.relative);
  const result = await commitImport(id, ["all"], async content => ({ title: content.match(/^#+\s+(.+)$/m)?.[1]?.slice(0, 80) || path.parse(preview.note!.relative).name, concepts: [], professor: "助教", difficulty: 2 }));
  await associateNoteTopic(preview.note.linkId, preview.note.versionId, result.slug);
  return result;
}
