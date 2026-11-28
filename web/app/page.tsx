"use client";

import { useEffect, useRef, useState } from "react";
import ChatMessage from "@/components/ChatMessage";
import ChatInput from "@/components/ChatInput";
import Markdown from "@/app/components/Markdown";
import { STORAGE } from "@/lib/storage-keys";
import { useLearningRecord } from "@/lib/use-learning-record";
import { toast } from "@/components/Toast";
import type { ClassCompletion } from "@/lib/class-completion";
import PracticePanel from "@/components/PracticePanel";
import type { FeedbackKind } from "@/lib/classroom-feedback";
import NoteSources from "@/components/NoteSources";
import type { NoteReference } from "@/lib/obsidian-store";
import ExportPanel from "@/components/ExportPanel";
import ClassroomReviewPrompt from "@/components/ClassroomReviewPrompt";
import { displayDialogue } from "@/lib/dialogue";
import RosterPicker from "@/components/RosterPicker";

interface ConceptOption { slug: string; title: string; professor: string; file: string; section?: string }
type EndSummary = ClassCompletion & { complete: boolean; warnings: string[] };

export default function ClassroomPage() {
  const [concepts, setConcepts] = useState<ConceptOption[]>([]);
  const [slug, setSlug] = useState("");
  const [error, setError] = useState("");
  const [desktop, setDesktop] = useState(false);
  const [modelLabel, setModelLabel] = useState('MiniMax M3');
  useEffect(() => {
    fetch('/api/health').then(r => r.json()).then(async health => {
      if (!health.desktopReady) return;
      setDesktop(true); setModelLabel('未配置 API');
      const response = await fetch('/api/providers');
      if (!response.ok) return;
      const providers = await response.json();
      const selected = providers.find((p: {role: string}) => p.role === 'classroom') || providers.find((p: {role: string}) => p.role === 'default');
      if (selected) setModelLabel(selected.model);
    }).catch(() => {});
  }, []);
  useEffect(() => {
    fetch("/api/library").then(async response => {
      if (!response.ok) throw new Error("读取课程列表失败");
      const data = await response.json();
      const all = Object.values(data.knowledgeBases || {}).flatMap(kb => (kb as { concepts: ConceptOption[] }).concepts);
      setConcepts(all);
      const requested = new URLSearchParams(window.location.search).get("concept");
      let last = "";
      try { last = localStorage.getItem(STORAGE.LAST_STUDIED) || ""; } catch {}
      const selected = requested || last || all[0]?.slug || "";
      if (requested && !all.some(c => c.slug === requested)) { setError("链接中的课程不存在，请从课程列表重新选择"); return; }
      setSlug(all.some(c => c.slug === selected) ? selected : all[0]?.slug || "");
    }).catch(error => setError(error.message));
    const onPop = () => setSlug(new URLSearchParams(window.location.search).get("concept") || "");
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  function selectCourse(value: string) {
    setSlug(value);
    setError("");
    const url = new URL(window.location.href);
    url.searchParams.set("concept", value);
    window.history.pushState(null, "", url);
    try { localStorage.setItem(STORAGE.LAST_STUDIED, value); } catch {}
  }
  const concept = concepts.find(c => c.slug === slug);
  return <div className="classroom-page" style={{ display: "flex", flexDirection: "column", height: "100vh", minWidth: 0 }}>
    <header style={{ padding: "0.75rem 1.25rem", borderBottom: "1px solid var(--border-color)", background: "var(--bg-header)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.75rem", flexWrap: "wrap" }}>
      <div>
        <div style={{ fontFamily: "var(--font-display)", fontWeight: 700 }}>{concept?.title || "选择课程"}</div>
        <div style={{ fontSize: "0.72rem", color: "var(--text-secondary)", marginTop: 3 }}>苏格拉底式教学 · {modelLabel}</div>
      </div>
      <select aria-label="选择课程" className="chapter-select" value={slug} onChange={e => selectCourse(e.target.value)} style={{ maxWidth: "100%" }}>
        {!concept && <option value="">选择课程</option>}
        {concepts.map(c => <option key={c.slug} value={c.slug}>{c.title}{desktop ? '' : ` (${c.professor})`}</option>)}
      </select>
    </header>
    {error && <p role="alert" style={{ padding: "1rem", color: "#b33" }}>{error}</p>}
    {concept ? <ClassroomSession key={slug} concept={concept} /> : <p style={{ padding: "2rem", color: "var(--text-secondary)" }}>从课程列表选择要学的章节。<a href="/library">打开知识库</a></p>}
  </div>;
}

function ClassroomSession({ concept }: { concept: ConceptOption }) {
  const { record, messages, loading, sending, error, send, refresh, pendingNotes } = useLearningRecord("classroom", concept.slug);
  const [ending, setEnding] = useState(false);
  const [summary, setSummary] = useState<EndSummary | null>(null);
  const [practice, setPractice] = useState(false);
  const [notes, setNotes] = useState<NoteReference[]>([]);
  const [hiddenBefore, setHiddenBefore] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const started = useRef(0);
  const busy = useRef(false);
  const bottom = useRef<HTMLDivElement>(null);
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const timer = setInterval(() => { if (started.current) setElapsed(Math.floor((Date.now() - started.current) / 1000)); }, 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const element = container.current;
    if (element && (element.scrollTop === 0 || element.scrollHeight - element.scrollTop - element.clientHeight < 220)) element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
  }, [messages.length]);

  async function sendMessage(value: string) {
    if (ending) return false;
    if (!started.current) started.current = Date.now();
    const ok = await send(value, notes);
    if (ok) {
      setSummary(null);
      try { localStorage.setItem(STORAGE.LAST_STUDIED, concept.slug); } catch {}
    }
    return ok;
  }

  async function feedback(messageIndex: number, kind: FeedbackKind) {
    try {
      const response = await fetch("/api/classroom-feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conceptSlug: concept.slug, messageIndex, content: messages[messageIndex].content, kind }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      toast(kind === "factual" ? "已加入待核对问题" : "已记录，将用于调整后续表达", "success");
    } catch (e) { toast((e as Error).message); }
  }

  async function endClass(completionId?: string) {
    if (busy.current || sending || loading || !messages.length || (summary && !completionId)) return;
    busy.current = true;
    setEnding(true);
    try {
      const response = await fetch("/api/end-class", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conceptSlug: concept.slug, completionId, generateFlashcards: true }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error || "下课保存失败，请重试");
      setSummary(result);
      started.current = 0;
      try {
        const learned = JSON.parse(localStorage.getItem(STORAGE.LEARNED) || "[]");
        if (result.steps.progress.status === "done" && !learned.includes(concept.slug)) localStorage.setItem(STORAGE.LEARNED, JSON.stringify([...learned, concept.slug]));
      } catch {}
    } catch (error) { toast((error as Error).message); }
    finally { setEnding(false); busy.current = false; }
  }

  return <>
    <RosterPicker scope={concept.slug} disabled={sending || ending} />
    <details className="classroom-context">
      <summary>教材与笔记 <span className="muted">{loading ? "读取中" : `已保存 ${messages.length} 条发言`}{notes.length ? ` · ${notes.length} 篇笔记` : ""}</span></summary>
      <div className="classroom-context-body">
      <div>本课教材：{concept.file} · {record?.identity.section || concept.section || "整篇教材"}</div>
      <a href={`/course?concept=${encodeURIComponent(concept.slug)}`}>本课教材、练习与整理记录</a>
      <NoteSources conceptSlug={concept.slug} disabled={sending || ending} onChange={setNotes} pendingNotes={pendingNotes} />
      {record?.materialHeading && <div>已匹配原文章节：{record.materialHeading}</div>}
      <div>{loading ? "正在读取本课记录…" : record ? `${record.exists ? "已读取" : "将保存至"}：${record.file}` : "本课记录读取失败"}</div>
      {record?.exists && <div>已保存 {record.messages.length} 条发言；换章节后只接续所选章节。</div>}
      {messages.length > 0 && <button className="btn-ghost" style={{ fontSize: "0.72rem" }} onClick={() => setHiddenBefore(hiddenBefore ? 0 : record?.messages.length || 0)}>
        {hiddenBefore ? "显示已有对话" : "收起已有对话"}
      </button>}
      </div>
    </details>
    {record?.materialWarning && <div role="status" className="classroom-warning">{record.materialWarning}</div>}
    {error && <div role="alert" style={{ padding: "0.7rem 1.25rem", color: "#b33" }}>{error}。草稿会保留。
      {!sending && <button className="btn-ghost" onClick={() => void refresh()}>重新读取记录</button>}
    </div>}
    <div ref={container} style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "1.25rem", display: "flex", flexDirection: "column", gap: "0.85rem" }}>
      {!loading && !messages.length && <div style={{ color: "var(--text-secondary)", margin: "2rem auto" }}>
        <p>本节学习：{concept.title}</p>
        <button className="btn-primary" disabled={sending || !record} onClick={() => void sendMessage("请从本节课的核心概念开始，用问题引导我学习。")}>开始本课</button>
      </div>}
      {displayDialogue(messages, concept.professor).slice(hiddenBefore).map((message, i) => <div key={i} id={`message-${i + hiddenBefore}`}>
        <ChatMessage role={message.role} speakerId={message.speakerId} content={message.content} index={i} useMarkdown />
        {message.role !== "user" && message.role !== "system" && <details style={{ fontSize: "0.75rem", marginLeft: 42 }}><summary>反馈</summary><div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{([ ["confusing", "太绕"], ["repetitive", "重复"], ["premature", "抢答"], ["factual", "事实存疑"] ] as const).map(([kind, label]) => <button key={kind} className="btn-ghost" onClick={() => void feedback(i + hiddenBefore, kind)}>{label}</button>)}</div></details>}
      </div>)}
      {sending && <div role="status" style={{ color: "var(--text-secondary)", fontSize: "0.8rem" }}>导师正在回应，完成后自动保存到本课记录…</div>}
      <ClassroomReviewPrompt conceptSlug={concept.slug} messageCount={record?.messages.length || 0} disabled={sending || ending} onPractice={() => setPractice(true)} />
      {summary && <div id="end-summary" style={{ background: "var(--bg-card)", border: "1px solid var(--border-color)", padding: "1rem", borderRadius: 8 }}>
        <div style={{ fontWeight: 700, marginBottom: 8 }}>{summary.complete ? "本次课堂整理已保存" : "课堂记录已保留，部分整理尚未完成"}</div>
        <p>进度：{summary.steps.progress.status === "done" ? "已保存" : "待重试"} · 日记：{summary.steps.diary.status === "done" ? "已保存" : "待重试"} · 闪卡：{summary.steps.flashcards.status === "done" ? "已保存" : "待重试"}</p>
        {!!summary.warnings.length && <div role="alert">{summary.warnings.join("；")}<button className="btn-ghost" disabled={ending} onClick={() => void endClass(summary.completionId)}>{ending ? "正在重试…" : "重试未完成步骤"}</button></div>}
        {summary.diary && <details open><summary>学习日记</summary><Markdown>{summary.diary}</Markdown></details>}
        <details><summary>概念卡 ({summary.flashcards.length} 张)</summary>
          {summary.flashcards.map((card, i) => <div key={i} style={{ margin: "0.75rem 0" }}><Markdown>{`**问题：** ${card.question}\n\n**答案：** ${card.answer}`}</Markdown></div>)}
          {!summary.flashcards.length && <p>本次闪卡尚未生成，请重试未完成步骤。</p>}
        </details>
        <button className="btn-ghost" onClick={() => window.print()}>导出 PDF</button>
        <ExportPanel kind="classroom" id={summary.completionId} />
        <PracticePanel conceptSlug={concept.slug} />
      </div>}
      {practice && <div><button className="btn-ghost" onClick={() => setPractice(false)}>返回课堂对话</button><PracticePanel conceptSlug={concept.slug} count={1} /></div>}
      <div ref={bottom} />
    </div>
    {elapsed > 0 && <div style={{ padding: "0.25rem 1.25rem", fontSize: "0.72rem", color: "var(--text-secondary)" }}>本次学习 {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}</div>}
    <ChatInput key={concept.slug} draftKey={`classroom:${concept.slug}`} onSend={sendMessage} disabled={loading || sending || ending || !record} placeholder="输入你的回答或问题…">
      <button className="btn-ghost" onClick={() => void endClass()} disabled={loading || sending || ending || !messages.length || !!summary}>{ending ? "正在整理…" : "下课"}</button>
      <button className="btn-ghost" aria-pressed={practice} disabled={sending || ending || !messages.length} onClick={() => setPractice(value => !value)}>{practice ? "收起练习" : "随堂一题"}</button>
    </ChatInput>
  </>;
}
