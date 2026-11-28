"use client";
import { useEffect, useRef, useState } from "react";
import type { KnowledgeEntry } from "@/lib/types";
import type { ClassCompletion } from "@/lib/class-completion";
import type { ExportReceipt } from "@/lib/obsidian-export";
import ExportPanel from "@/components/ExportPanel";
import Markdown from "@/app/components/Markdown";
interface Overview {
  concept: KnowledgeEntry; material: string; materialTruncated: boolean;
  completions: Array<Pick<ClassCompletion, "completionId" | "createdAt" | "steps">>;
  practices: Array<{ id: string; count: number; createdAt: number; attempts: number }>;
  queueCount: number; notes: Array<{ id: string; relative: string; active: boolean }>; exports: ExportReceipt[];
}
export default function CoursePage() {
  const [data, setData] = useState<Overview | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<ClassCompletion | null>(null), running = useRef(false);
  const slug = useRef("");
  async function load() {
    setError("");
    const response = await fetch(`/api/course?concept=${encodeURIComponent(slug.current)}`), result = await response.json();
    if (!response.ok) throw new Error(result.error); setData(result);
  }
  useEffect(() => { slug.current = new URLSearchParams(location.search).get("concept") || ""; void load().catch(e => setError(e.message)); }, []);
  async function openCompletion(id: string, retry = false) {
    if (running.current) return;
    running.current = true; setBusy(true); setError("");
    try {
      const response = await fetch(retry ? "/api/end-class" : `/api/end-class?completionId=${id}`, retry ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conceptSlug: slug.current, completionId: id }) } : undefined);
      const result = await response.json(); if (!response.ok) throw new Error(result.error); setSummary(result);
      if (retry) await load();
    } catch (e) { setError((e as Error).message); }
    finally { running.current = false; setBusy(false); }
  }
  const href = (route: string) => `${route}?concept=${encodeURIComponent(slug.current)}`;
  return <main style={{ width: "100%", maxWidth: 1000, margin: "0 auto", padding: "1.5rem", overflowWrap: "anywhere" }}>
    {error && <p role="alert">{error} <a href="/library">返回知识库</a><button className="btn-ghost" onClick={() => void load().catch(e => setError(e.message))}>重新读取</button></p>}
    {!data && !error && <p>正在读取课程...</p>}
    {data && <>
      <h1 style={{ fontSize: "1.5rem" }}>{data.concept.title}</h1>
      <p>{data.concept.concepts.join(" · ")}</p>
      <nav aria-label="本课学习入口" style={{ display: "flex", flexWrap: "wrap", gap: 16, paddingBlock: 16 }}>
        <a href={href("/")}>进入课堂</a><a href={href("/quiz")}>练习</a><a href={href("/review")}>复习队列 ({data.queueCount})</a><a href={href("/flashcards")}>本课闪卡</a><a href={href("/feynman")}>费曼复习</a><a href={href("/notes")}>关联笔记</a>
      </nav>
      <details><summary>授课材料：{data.concept.file}</summary>{data.materialTruncated && <p>此处仅预览前 24000 字符，正式材料未截断。</p>}<pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 420, overflow: "auto", fontFamily: "inherit" }}>{data.material || "没有匹配到教材正文，请检查导入和章节范围。"}</pre></details>
      <section style={{ paddingBlock: 20, borderBottom: "1px solid var(--border-color)" }}>
        <h2 style={{ fontSize: "1.1rem" }}>课堂整理</h2>
        {!data.completions.length && <p>尚无本课的分步整理记录；原课堂对话仍从课堂入口读取。</p>}
        {data.completions.map(item => <div key={item.completionId} style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", marginBlock: 10 }}>
          <span>{new Date(item.createdAt).toLocaleString()} · {Object.values(item.steps).every(step => ["done", "skipped"].includes(step.status)) ? "整理已完成" : "部分步骤待完成"}</span><button className="btn-ghost" disabled={busy} onClick={() => void openCompletion(item.completionId)}>查看记录</button>
        </div>)}
        {summary && <div>
          {Object.entries(summary.steps).map(([name, step]) => <p key={name}>{name}：{step.status}{step.error && ` · ${step.error}`}</p>)}
          {Object.values(summary.steps).some(step => !["done", "skipped"].includes(step.status)) && <button className="btn-secondary" disabled={busy} onClick={() => void openCompletion(summary.completionId, true)}>重试未完成整理</button>}
          <details open><summary>学习日记（AI 整理）</summary><Markdown>{summary.diary || "尚未生成"}</Markdown></details>
          <details><summary>真实课堂对话</summary><Markdown>{summary.summary}</Markdown></details>
          <ExportPanel key={summary.completionId} kind="classroom" id={summary.completionId} />
        </div>}
      </section>
      <section style={{ paddingBlock: 20, borderBottom: "1px solid var(--border-color)" }}><h2 style={{ fontSize: "1.1rem" }}>练习与纠错</h2>
        {!data.practices.length && <p>还没有练习记录。</p>}
        {data.practices.map(item => <p key={item.id}><a href={`${href("/quiz")}&practice=${item.id}`}>{new Date(item.createdAt).toLocaleString()} · {item.count}题 · {item.attempts}次作答</a></p>)}
      </section>
      <section style={{ paddingBlock: 20 }}><h2 style={{ fontSize: "1.1rem" }}>原笔记与输出</h2>
        {data.notes.map(note => <p key={note.id}>{note.relative} · {note.active ? "已关联" : "已断开，保留历史来源"}</p>)}
        {data.exports.map(item => <p key={item.kind + item.id}>{item.title}：{item.relative}</p>)}
        <ExportPanel kind="course" id={data.concept.slug} />
      </section>
    </>}
  </main>;
}
