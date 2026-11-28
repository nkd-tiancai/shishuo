"use client";
import { useEffect, useRef, useState } from "react";
import type { VaultConfig, NoteLink, NotePreview, NotePurpose } from "@/lib/obsidian-store";
import type { ImportPreview } from "@/lib/import-preview";
import ImportPreviewPanel from "@/components/ImportPreviewPanel";
const labels: Record<NotePurpose, string> = { reference: "参考资料", understanding: "我的理解", discussion: "待讨论问题" };
const states: Record<string, string> = { current: "与确认版本一致", updated: "原文已更新，课堂仍使用已确认快照", missing: "原文已删除或移动，请重新定位", unauthorized: "原路径未获授权" };

export default function NotesPage() {
  const [config, setConfig] = useState<VaultConfig | null>(null), [links, setLinks] = useState<NoteLink[]>([]);
  const [grants, setGrants] = useState(""), [query, setQuery] = useState(""), [files, setFiles] = useState<string[]>([]);
  const [relative, setRelative] = useState(""), [purpose, setPurpose] = useState<NotePurpose>("discussion"), [conceptSlug, setConcept] = useState("");
  const [courses, setCourses] = useState<Array<{slug: string; title: string}>>([]);
  const [bases, setBases] = useState<Array<{ key: string; label: string }>>([]), [targetBase, setTargetBase] = useState("");
  const [topic, setTopic] = useState<ImportPreview | null>(null), [createdTopic, setCreatedTopic] = useState("");
  const [startLine, setStart] = useState(1), [endLine, setEnd] = useState("");
  const [preview, setPreview] = useState<NotePreview | null>(null), [linkId, setLinkId] = useState<string>();
  const [error, setError] = useState(""), [notice, setNotice] = useState(""), [statuses, setStatuses] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false), running = useRef(false);
  const [picker, setPicker] = useState<{ relative: string; entries: Array<{relative: string; name: string; kind: string}>; truncated: boolean } | null>(null);
  const chosen = grants.split(/\r?\n/).map(value => value.trim()).filter(Boolean);
  const openFolder = (relative: string) => run(async () => setPicker(await request({ action: "locations", relative })));
  async function request(body?: Record<string, unknown>, suffix = "") {
    const response = await fetch(`/api/notes${suffix}`, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
    const data = await response.json(); if (!response.ok) throw new Error(data.error || "笔记操作失败"); return data;
  }
  async function load() {
    const data = await request(); setConfig(data.config); setLinks(data.links); setGrants(data.config.grants.map((g: {relative: string}) => g.relative).join("\n"));
  }
  async function run(task: () => Promise<void>) {
    if (running.current) return;
    running.current = true; setBusy(true); setError(""); setNotice("");
    try { await task(); } catch (e) { setError((e as Error).message); }
    finally { running.current = false; setBusy(false); }
  }
  useEffect(() => {
    void run(async () => {
      await load();
      const response = await fetch("/api/library"), data = await response.json();
      if (!response.ok) throw new Error("课程列表读取失败");
      setCourses(Object.values(data.knowledgeBases || {}).flatMap(kb => (kb as { concepts: Array<{slug: string; title: string}> }).concepts));
      const available = Object.entries(data.knowledgeBases || {}).map(([key, value]) => ({ key, label: (value as {label: string}).label }));
      setBases(available); setTargetBase(available[0]?.key || "");
      setConcept(new URLSearchParams(location.search).get("concept") || "");
    });
  }, []);
  async function configure(enabled: boolean, useDraft = true) {
    if (!config) return;
    const savedGrants = config.grants;
    await run(async () => {
      const data = await request({ action: "configure", enabled, grants: useDraft ? grants.split(/\r?\n/).map(s => s.trim()).filter(Boolean) : savedGrants });
      setConfig(data.config); setFiles([]); setPreview(null);
      setNotice(enabled ? "授权已保存；没有读取任何笔记正文。" : "连接已关闭，原笔记与历史快照保留。");
    });
  }
  function selectFile(file: string, existing?: NoteLink) {
    setRelative(file); setLinkId(existing?.id); setPreview(null); setStart(1); setEnd("");
    if (existing) { setPurpose(existing.purpose); setConcept(existing.conceptSlug || ""); }
  }
  return <main className="notes-page" style={{ width: "100%", maxWidth: 960, padding: "1.5rem", margin: "0 auto", overflowWrap: "anywhere" }}>
    <h1 style={{ fontSize: "1.5rem" }}>笔记连接</h1>
    {error && <p role="alert" style={{ color: "#a33" }}>{error}<button className="btn-ghost" disabled={busy} onClick={() => void run(load)}>重新读取配置</button></p>}
    {notice && <p role="status">{notice}</p>}
    {!config && <p>正在读取配置...</p>}
    {config && <>
      <section style={{ paddingBlock: 16, borderBottom: "1px solid var(--border-color)" }}>
        <div className="section-heading"><h2>课堂记录导出</h2><span className="connection-status">{config.enabled ? "已连接" : "未连接"}</span></div>
        <dl className="vault-locations"><dt>Obsidian 知识库</dt><dd>{config.root}</dd><dt>课堂整理保存到</dt><dd>{config.output}</dd></dl>
        {!config.enabled ? <button className="btn-primary" disabled={busy} onClick={() => void configure(true, false)}>{config.grants.length ? "重新连接知识库" : "启用课堂记录导出"}</button> : <div className="action-row"><a href="/library" className="btn-primary">选择课程</a><button className="btn-ghost" disabled={busy} onClick={() => void configure(false, false)}>断开连接</button></div>}
      </section>
      <section className="note-permissions">
        <details>
          <summary>从 Obsidian 接入笔记 <span className="muted">可选 · 已授权 {config.grants.length} 项</span></summary>
          <div className="action-row"><button className="btn-secondary" disabled={busy} onClick={() => void openFolder("")}>选择笔记或文件夹</button><span className="muted">只查看名称，保存后才授权所选范围</span></div>
          {picker && <div className="vault-picker" aria-label="选择授权范围">
            <div className="action-row"><button className="btn-ghost" disabled={busy || !picker.relative} onClick={() => void openFolder(picker.relative.split("/").slice(0, -1).join("/"))}>上一级</button><strong>{picker.relative || "知识库"}</strong><button className="btn-ghost" disabled={busy} onClick={() => setPicker(null)}>关闭</button></div>
            {!!picker.relative && <button className="btn-secondary" disabled={busy || chosen.includes(picker.relative)} onClick={() => setGrants([...chosen, picker.relative].join("\n"))}>选择当前文件夹</button>}
            <div className="vault-picker-list">{picker.entries.map(entry => <div className="vault-picker-row" key={entry.relative}><span className="muted">{entry.kind === "directory" ? "文件夹" : "笔记"}</span><button className="file-name" disabled={busy} onClick={() => entry.kind === "directory" ? void openFolder(entry.relative) : setGrants([...new Set([...chosen, entry.relative])].join("\n"))}>{entry.name}</button><button className="btn-ghost" disabled={busy || chosen.includes(entry.relative)} onClick={() => setGrants([...new Set([...chosen, entry.relative])].join("\n"))}>{chosen.includes(entry.relative) ? "已选择" : "选择"}</button></div>)}</div>
            {!picker.entries.length && <p className="muted">此目录没有可选笔记或子文件夹。</p>}
            {picker.truncated && <p role="status">目录条目过多，请在高级设置中指定更小的范围。</p>}
          </div>}
          <ul className="grant-list">{chosen.map(value => <li key={value}><span>{value}</span><button className="btn-ghost" disabled={busy} onClick={() => setGrants(chosen.filter(item => item !== value).join("\n"))}>移除</button></li>)}</ul>
          <button className="btn-primary" disabled={busy} onClick={() => void configure(true)}>保存所选授权</button>
          <details className="advanced-paths"><summary>高级：手动填写路径</summary><label>库内相对路径，每行一个<textarea value={grants} onChange={event => setGrants(event.target.value)} disabled={busy} rows={3} /></label></details>
        </details>
      </section>
      {config.enabled && config.grants.length > 0 && <section style={{ paddingBlock: 16, borderBottom: "1px solid var(--border-color)" }}>
        <h2 style={{ fontSize: "1.1rem" }}>选择笔记</h2>
        <form onSubmit={event => { event.preventDefault(); void run(async () => { const data = await request(undefined, `?action=browse&q=${encodeURIComponent(query)}`); setFiles(data.files); if (data.truncated) setNotice("结果已达到浏览上限，请缩小授权目录。"); }); }} style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <input aria-label="按文件名查找 Markdown" value={query} onChange={event => setQuery(event.target.value)} placeholder="笔记文件名" style={{ flex: "1 1 180px", minWidth: 0 }} /><button className="btn-secondary" disabled={busy}>查找文件名</button>
        </form>
        <div style={{ maxHeight: 240, overflow: "auto", marginBlock: 12 }}>{files.map(file => <button key={file} className="btn-ghost" disabled={busy} onClick={() => selectFile(file)} style={{ display: "block", textAlign: "left", overflowWrap: "anywhere", width: "100%" }}>{file}</button>)}</div>
        {relative && <fieldset disabled={busy} style={{ padding: 0, border: 0 }}>
          <legend>{linkId ? "更新或重新定位关联" : "预览单篇笔记"}：{relative}</legend>
          {linkId && <label>新位置（库内相对路径）<input style={{ display: "block", width: "100%" }} value={relative} onChange={event => { setRelative(event.target.value); setPreview(null); }} /></label>}
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBlock: 12 }}>
            <label>用途 <select value={purpose} onChange={event => { setPurpose(event.target.value as NotePurpose); setPreview(null); }}>{Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            <label>关联课程 <select value={conceptSlug} onChange={event => { setConcept(event.target.value); setPreview(null); }} style={{ maxWidth: "100%" }}><option value="">暂不关联课程</option>{courses.map(course => <option key={course.slug} value={course.slug}>{course.title}</option>)}</select></label>
            <label>起始行 <input type="number" min={1} value={startLine} onChange={event => { setStart(Number(event.target.value)); setPreview(null); }} style={{ width: 75 }} /></label>
            <label>结束行 <input type="number" min={startLine} value={endLine} placeholder="默认前200行" onChange={event => { setEnd(event.target.value); setPreview(null); }} style={{ width: 110 }} /></label>
          </div>
          <button className="btn-secondary" onClick={() => void run(async () => { const data = await request({ action: "preview", relative, purpose, conceptSlug: conceptSlug || undefined, linkId, startLine, endLine: endLine ? Number(endLine) : undefined }); setPreview(data.preview); })}>读取所选片段并预览</button>
        </fieldset>}
        {preview && <div style={{ marginBlock: 16 }}>
          <strong>{preview.relative} · {labels[preview.purpose]}</strong><p>第 {preview.startLine}–{preview.endLine} 行 / 全文 {preview.totalLines} 行 · 版本 {preview.hash.slice(0, 8)}</p>
          <pre tabIndex={0} style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 400, overflow: "auto", fontFamily: "inherit" }}>{preview.content}</pre>
          <button className="btn-primary" disabled={busy} onClick={() => void run(async () => { await request({ action: "confirm", id: preview.id }); setPreview(null); setRelative(""); setLinkId(undefined); await load(); setNotice("已确认快照，源笔记保持不变；发送给模型前仍需选择并确认片段。"); })}>确认此版本与用途</button>
        </div>}
      </section>}
      {(links.length > 0 || config.grants.length > 0) && <section style={{ paddingBlock: 16 }}>
        <h2 style={{ fontSize: "1.1rem" }}>关联记录</h2>
        <label>新主题归属知识库 <select value={targetBase} onChange={event => setTargetBase(event.target.value)} disabled={busy || !!topic}>{bases.map(base => <option key={base.key} value={base.key}>{base.label}</option>)}</select></label>
        {topic && <ImportPreviewPanel key={topic.id} preview={topic} busy={busy} onCancel={() => setTopic(null)} onConfirm={() => void run(async () => {
          const data = await request({ action: "topic-confirm", id: topic.id });
          setCreatedTopic(data.result.slug); setTopic(null); await load(); setNotice("已建立学习主题，原笔记未被改写。课堂使用前仍需确认发送的片段。");
        })} />}
        {createdTopic && <p><a href={`/course?concept=${encodeURIComponent(createdTopic)}`}>进入新学习主题</a></p>}
        {!links.length && <p>尚未关联笔记。</p>}
        {links.map(link => <article key={link.id} style={{ paddingBlock: 12, borderBottom: "1px solid var(--border-color)" }}>
          <strong>{link.relative}</strong><p>{labels[link.purpose]} · {courses.find(c => c.slug === link.conceptSlug)?.title || "未关联课程"} · {link.active ? "已关联" : "已断开"} · {link.versions.length} 个确认版本</p>
          {statuses[link.id] && <p role="status">{states[statuses[link.id]]}</p>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn-ghost" disabled={busy || !config.enabled} onClick={() => void run(async () => { const data = await request({ action: "status", id: link.id }); setStatuses(current => ({ ...current, [link.id]: data.state })); })}>检查原文更新</button>
            <button className="btn-ghost" disabled={busy || !config.enabled} onClick={() => selectFile(link.relative, link)}>预览更新或重新定位</button>
            {link.active && <button className="btn-ghost" disabled={busy || !config.enabled || !targetBase || !!topic} onClick={() => void run(async () => { const data = await request({ action: "topic-preview", id: link.id, kbName: targetBase }); setTopic(data.preview); })}>作为新学习主题预览</button>}
            {link.active && <button className="btn-ghost" disabled={busy} onClick={() => void run(async () => { await request({ action: "disconnect", id: link.id }); await load(); })}>断开关联</button>}
            {link.conceptSlug && <a href={`/?concept=${encodeURIComponent(link.conceptSlug)}`}>进入课堂</a>}
          </div>
          <details><summary>已确认的历史片段</summary>{link.versions.map(version => <div key={version.id}><p>{new Date(version.confirmedAt).toLocaleString()} · {version.relative} · {labels[version.purpose]}</p><pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{version.content}</pre></div>)}</details>
        </article>)}
      </section>}
    </>}
  </main>;
}
