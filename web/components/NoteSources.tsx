"use client";
import { useEffect, useState } from "react";
import type { NoteLink, NoteReference } from "@/lib/obsidian-store";
const purposeLabels = { reference: "参考资料", understanding: "我的理解", discussion: "待讨论问题" };

export default function NoteSources({ conceptSlug, disabled, onChange, pendingNotes = [] }: { conceptSlug: string; disabled?: boolean; onChange: (notes: NoteReference[]) => void; pendingNotes?: NoteReference[] }) {
  const [links, setLinks] = useState<NoteLink[]>([]), [selected, setSelected] = useState<string[]>([]), [error, setError] = useState("");
  const [versions, setVersions] = useState<Record<string, string>>({});
  const versionFor = (link: NoteLink) => link.versions.find(version => version.id === (versions[link.id] || pendingNotes.find(note => note.linkId === link.id)?.versionId)) || link.versions.at(-1)!;
  useEffect(() => {
    let active = true;
    fetch(`/api/notes?concept=${encodeURIComponent(conceptSlug)}`).then(async response => {
      const data = await response.json(); if (!response.ok) throw new Error(data.error);
      if (active) setLinks(data.config.enabled ? data.links.filter((link: NoteLink) => link.active) : []);
    }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [conceptSlug]);
  function choose(id: string, checked: boolean) {
    const next = checked ? [...selected, id] : selected.filter(value => value !== id);
    if (next.length > 3) { setError("每次最多选择三篇"); return; }
    setError(""); setSelected(next);
    onChange(links.filter(link => next.includes(link.id)).map(link => ({ linkId: link.id, versionId: versionFor(link).id })));
  }
  return <details style={{ paddingBlock: 8, fontSize: "0.8rem", overflowWrap: "anywhere" }}>
    <summary>本次使用的笔记 ({selected.length})</summary>
    {error && <p role="alert">{error}</p>}
    {pendingNotes.length > 0 && <p>待重试消息须使用原来确认的版本；不会自动改用新笔记。</p>}
    {links.map(link => { const version = versionFor(link); return <div key={link.id} style={{ marginBlock: 12 }}>
      <strong>{version.relative} · {purposeLabels[version.purpose]}</strong>
      {link.versions.length > 1 && <label style={{ display: "block" }}>确认版本 <select value={version.id} disabled={disabled} onChange={event => { setVersions(current => ({ ...current, [link.id]: event.target.value })); choose(link.id, false); }}>{link.versions.map(item => <option key={item.id} value={item.id}>{new Date(item.confirmedAt).toLocaleString()} · {item.hash.slice(0, 8)}</option>)}</select></label>}
      <p>第 {version.startLine}–{version.endLine} 行 · 已确认快照 {version.hash.slice(0, 8)}</p>
      <pre style={{ whiteSpace: "pre-wrap", maxHeight: 180, overflow: "auto", fontFamily: "inherit" }}>{version.content}</pre>
      <label><input type="checkbox" checked={selected.includes(link.id)} disabled={disabled} onChange={event => choose(link.id, event.target.checked)} /> 确认将上述片段发送给本次课堂或练习使用的模型</label>
    </div>; })}
    <a href={`/notes?concept=${encodeURIComponent(conceptSlug)}`}>{links.length ? "管理关联与更新" : "选择并关联笔记"}</a>
  </details>;
}
