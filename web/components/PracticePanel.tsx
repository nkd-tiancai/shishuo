"use client";

import { useEffect, useRef, useState } from "react";
import Markdown from "@/app/components/Markdown";
import type { PracticeView } from "@/lib/practice-store";
import type { NoteReference } from "@/lib/obsidian-store";
import NoteSources from "./NoteSources";
import ExportPanel from "./ExportPanel";

const verdicts = { correct: "正确", partial: "部分正确", incorrect: "需要纠正", uncertain: "待确认" };
export default function PracticePanel({ conceptSlug, count = 3, initialId, initialQuestion, focusId }: { conceptSlug: string; count?: 1 | 3; initialId?: string; initialQuestion?: string; focusId?: string }) {
  const [set, setSet] = useState<PracticeView | null>(null);
  const [sets, setSets] = useState<PracticeView[]>([]);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [notes, setNotes] = useState<NoteReference[]>([]);
  const [pendingNotes, setPendingNotes] = useState<NoteReference[]>([]);
  const pendingKey = `socratopia-practice-pending:${conceptSlug}:${count}${focusId ? `:${focusId}` : ""}`;
  const alive = useRef(true);
  const question = set?.questions[index];
  const attempt = set?.attempts.find(a => a.id === question?.round.id);
  const draftKey = question ? `socratopia-practice-draft:${question.round.id}` : "";
  useEffect(() => {
    alive.current = true;
    void (async () => {
      try {
        const response = await fetch(`/api/practice?concept=${encodeURIComponent(conceptSlug)}`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (!alive.current) return;
        const matching = data.practices.filter((s: PracticeView) => s.id === initialId || (s.count === count && (!focusId || s.focus?.id === focusId)));
        setSets(matching);
        const selected = matching.find((s: PracticeView) => s.id === initialId) || matching[0] || null;
        setSet(selected);
        setIndex(Math.max(0, selected?.questions.findIndex((q: PracticeView["questions"][number]) => q.id === initialQuestion) ?? 0));
      } catch (e) { if (alive.current) setError((e as Error).message); }
      finally { if (alive.current) setLoaded(true); }
    })();
    return () => { alive.current = false; };
  }, [conceptSlug, count, initialId, initialQuestion, focusId]);
  useEffect(() => {
    try { setAnswer(draftKey ? localStorage.getItem(draftKey) || "" : ""); }
    catch { setError("草稿存储不可用，请保留答案后再离开页面"); }
  }, [draftKey]);
  useEffect(() => {
    setNotes([]);
    try {
      const value = localStorage.getItem(pendingKey);
      setPendingNotes(value?.startsWith("{") ? JSON.parse(value).notes || [] : []);
    } catch { setError("待重试练习记录无法读取，请保留本页后检查浏览器存储"); }
  }, [pendingKey]);

  async function run(body: Record<string, unknown>) {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setError("");
    try {
      const response = await fetch("/api/practice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "操作失败");
      if (alive.current) {
        setSet(data.practice);
        setSets(previous => [data.practice, ...previous.filter(s => s.id !== data.practice.id)]);
        if (body.action === "create") setIndex(0);
      }
      return true;
    } catch (e) { if (alive.current) setError((e as Error).message); return false; }
    finally { busyRef.current = false; if (alive.current) setBusy(false); }
  }
  async function create() {
    if (busyRef.current) return;
    try {
      const value = localStorage.getItem(pendingKey);
      const pending: { requestId: string; notes: NoteReference[] } = value?.startsWith("{") ? JSON.parse(value) : { requestId: value || crypto.randomUUID(), notes };
      setPendingNotes(pending.notes);
      if (JSON.stringify(pending.notes) !== JSON.stringify(notes)) { setError("待重试练习使用了不同笔记。请重新勾选原确认版本，或放弃待重试请求后新建。"); return; }
      localStorage.setItem(pendingKey, JSON.stringify(pending));
      if (await run({ action: "create", conceptSlug, count, requestId: pending.requestId, notes, focusId })) { localStorage.removeItem(pendingKey); if (alive.current) setPendingNotes([]); }
    } catch { setError("无法保存练习请求，请检查浏览器存储后重试"); }
  }
  const act = (action: string) => run({ action, id: set!.id, questionId: question!.id, roundId: question!.round.id, answer });
  return <section aria-label={count === 1 ? "随堂练习" : "课后短练"} style={{ padding: "1rem 0", minWidth: 0 }}>
    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <strong>{count === 1 ? "随堂一题" : "课后短练"}</strong>
      <button className="btn-ghost" disabled={!loaded || busy} onClick={() => void create()}>{busy ? "处理中…" : set ? "新建练习" : count === 1 ? "生成一道题" : "生成三道题"}</button>
      {sets.length > 1 && <select aria-label="练习记录" value={set?.id || ""} disabled={busy} onChange={e => { setSet(sets.find(s => s.id === e.target.value)!); setIndex(0); }}>
        {sets.map(s => <option key={s.id} value={s.id}>{new Date(s.createdAt).toLocaleString()} · {s.questions.length}题</option>)}
      </select>}
    </div>
    {error && <p role="alert" style={{ color: "#a33" }}>{error}</p>}
    {error && <button className="btn-ghost" disabled={busy} onClick={() => { try { localStorage.removeItem(pendingKey); setPendingNotes([]); setError(""); } catch { setError("浏览器存储不可用"); } }}>放弃待重试请求</button>}
    <NoteSources key={pendingKey} conceptSlug={conceptSlug} disabled={busy} onChange={setNotes} pendingNotes={pendingNotes} />
    {!loaded && <p role="status">正在读取练习…</p>}
    {set && question && <>
      <div style={{ display: "flex", gap: 6, margin: "0.75rem 0", flexWrap: "wrap" }}>{set.questions.map((q, i) => <button className={i === index ? "btn-primary" : "btn-ghost"} key={q.id} disabled={busy} aria-pressed={i === index} onClick={() => setIndex(i)}>第{i + 1}题{set.attempts.some(a => a.id === q.round.id) ? " · 已答" : q.round.skipped ? " · 跳过" : ""}</button>)}</div>
      <Markdown>{question.prompt}</Markdown>
      {set.focus && <details><summary>这组回练对应的原理解问题</summary><Markdown>{`用户原话：${set.focus.userQuote}\n\n课堂回应（可质疑）：${set.focus.teacherQuote}`}</Markdown><a href={`/review?concept=${encodeURIComponent(conceptSlug)}`}>返回确认与纠错</a></details>}
      <p style={{ color: "var(--text-secondary)", fontSize: "0.8rem" }}>考点：{question.concept} · {set.source.kind === "textbook" ? "根据教材生成，非原题引用" : "概念练习，无匹配教材"}</p>
      <details><summary>出题依据：{set.source.file}</summary><Markdown>{set.source.text || "没有匹配的教材原文"}</Markdown></details>
      {set.notes?.map(note => <details key={note.id}><summary>已确认笔记依据：{note.relative} · {note.hash.slice(0, 8)}</summary><Markdown>{note.content}</Markdown></details>)}
      <ExportPanel key={set.id} kind="practice" id={set.id} />
      {question.hint && <div><strong>提示</strong><Markdown>{question.hint}</Markdown></div>}
      {question.solution && <div><strong>参考解析</strong><Markdown>{question.solution}</Markdown></div>}
      {!attempt ? <>
        <textarea aria-label="本题答案" value={answer} disabled={busy} onChange={e => { setAnswer(e.target.value); try { localStorage.setItem(draftKey, e.target.value); } catch { setError("草稿未能保存，请勿关闭页面"); } }} style={{ width: "100%", boxSizing: "border-box", minHeight: 130, marginTop: 12 }} />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
          <button className="btn-primary" disabled={busy || !answer.trim()} onClick={() => void act("answer")}>提交本题</button>
          <button className="btn-ghost" disabled={busy || question.round.hintShown} onClick={() => void act("hint")}>给个提示</button>
          <button className="btn-ghost" disabled={busy || question.round.solutionShown} onClick={() => void act("solution")}>查看解析</button>
          <button className="btn-ghost" disabled={busy || question.round.skipped} onClick={() => void act("skip")}>{question.round.skipped ? "已跳过" : "先跳过"}</button>
        </div>
      </> : <div>
        <h3 style={{ fontSize: "1rem" }}>{attempt.disputed ? "批改有异议，待确认" : verdicts[attempt.verdict]}{attempt.usedHint || attempt.viewedSolution ? " · 借助提示或解析" : " · 独立作答"}</h3>
        <Markdown>{attempt.feedback}</Markdown><p>批改依据：{attempt.evidence}</p>
        <button className="btn-ghost" disabled={busy || attempt.disputed} onClick={() => void run({ action: "dispute", id: set.id, attemptId: attempt.id })}>我不同意这个判断</button>
        <button className="btn-ghost" disabled={busy} onClick={() => void act("retry")}>重新练习</button>
      </div>}
      <details style={{ marginTop: 12 }}><summary>本题历次作答（{set.attempts.filter(a => a.questionId === question.id).length}）</summary>
        {set.attempts.filter(a => a.questionId === question.id).map(a => <article key={a.id}><p>{new Date(a.createdAt).toLocaleString()} · {a.disputed ? "待确认" : verdicts[a.verdict]}</p><Markdown>{a.answer}</Markdown><Markdown>{a.feedback}</Markdown></article>)}
      </details>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 16 }}><a href={`/review?concept=${encodeURIComponent(conceptSlug)}`}>复习队列</a><a href={`/feynman?concept=${encodeURIComponent(conceptSlug)}&point=${encodeURIComponent(question.concept)}`}>用费曼法再讲一遍</a><a href={`/?concept=${encodeURIComponent(conceptSlug)}`}>回课堂</a></div>
    </>}
  </section>;
}
