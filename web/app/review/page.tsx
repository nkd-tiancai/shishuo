"use client";
import { useEffect, useState } from "react";
import Markdown from "@/app/components/Markdown";
import type { ClassroomFeedback } from "@/lib/classroom-feedback";
import type { LearningObservation } from "@/lib/learning-observations";
interface Item { setId: string; questionId: string; conceptSlug: string; conceptTitle: string; concept: string; prompt: string; status: string }
export default function ReviewPage() {
  const [items, setItems] = useState<Item[]>([]), [error, setError] = useState(""), [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<ClassroomFeedback[]>([]), [feedbackError, setFeedbackError] = useState(""), [resolving, setResolving] = useState("");
  const [observations, setObservations] = useState<LearningObservation[]>([]), [observationError, setObservationError] = useState("");
  async function load() {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/practice?queue=1"), data = await response.json();
      if (!response.ok) throw new Error(data.error);
      const concept = new URLSearchParams(location.search).get("concept");
      setItems(data.queue.filter((item: Item) => !concept || item.conceptSlug === concept));
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
    setFeedbackError("");
    try {
      const response = await fetch("/api/classroom-feedback"), data = await response.json();
      if (!response.ok) throw new Error(data.error);
      const concept = new URLSearchParams(location.search).get("concept");
      setFeedback(data.feedback.filter((item: ClassroomFeedback) => item.status !== "resolved" && (!concept || item.conceptSlug === concept)));
    } catch (e) { setFeedbackError((e as Error).message); }
    setObservationError("");
    try {
      const concept = new URLSearchParams(location.search).get("concept") || "";
      const response = await fetch(`/api/observations?concept=${encodeURIComponent(concept)}`), data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setObservations(data.observations.filter((item: LearningObservation) => ["pending", "confirmed"].includes(item.misconceptionStatus)).sort((a: LearningObservation, b: LearningObservation) => Number(b.misconceptionStatus === "confirmed") - Number(a.misconceptionStatus === "confirmed")));
    } catch (e) { setObservationError((e as Error).message); }
  }
  async function changeObservation(id: string, action: string) {
    setResolving(id);
    try {
      const response = await fetch("/api/observations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action }) }), data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setObservations(items => items.map(item => item.id === id ? data.observation : item).filter(item => ["pending", "confirmed"].includes(item.misconceptionStatus)));
    } catch (e) { setObservationError((e as Error).message); }
    finally { setResolving(""); }
  }
  async function resolve(id: string) {
    setResolving(id);
    try {
      const response = await fetch("/api/classroom-feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "resolve", id }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setFeedback(rows => rows.filter(row => row.id !== id));
    } catch (e) { setFeedbackError((e as Error).message); }
    finally { setResolving(""); }
  }
  useEffect(() => { void load(); }, []);
  return <main style={{ width: "100%", maxWidth: 900, margin: "0 auto", padding: "1.5rem" }}>
    <h1 style={{ fontSize: "1.5rem" }}>复习队列</h1>
    {error && <p role="alert">{error}<button className="btn-ghost" onClick={() => void load()}>重试</button></p>}
    {loading ? <p role="status">读取中…</p> : !error && !items.length ? <p>目前没有待回练或待确认的练习。</p> : items.map(item => <article key={item.setId + item.questionId} style={{ borderBottom: "1px solid var(--border-color)", padding: "1rem 0" }}>
      <strong>{item.conceptTitle} · {item.concept}</strong><p>{item.status === "pending" ? "待确认：存在异议或批改不确定" : "待回练"}</p>
      <Markdown>{item.prompt}</Markdown>
      <a href={`/quiz?concept=${encodeURIComponent(item.conceptSlug)}&practice=${item.setId}&question=${item.questionId}`}>查看作答并回练</a>
    </article>)}
    <h2 style={{ fontSize: "1.15rem", marginTop: 24 }}>课堂理解待确认</h2>
    {observationError && <p role="alert">{observationError}</p>}
    {observations.map(item => <article key={item.id} style={{ paddingBlock: 16, borderBottom: "1px solid var(--border-color)" }}>
      <strong>{item.topic} · {item.misconceptionStatus === "pending" ? "候选，尚未认定是误解" : "已由你确认，待回练"}</strong>
      {item.previousPrompt && <details><summary>当时的问题或上下文</summary><Markdown>{item.previousPrompt}</Markdown></details>}
      <p>你的原话</p><Markdown>{item.userQuote}</Markdown><p>老师的回应（可质疑）</p><Markdown>{item.teacherQuote}</Markdown>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {item.misconceptionStatus === "pending" ? <button className="btn-ghost" disabled={!!resolving} onClick={() => void changeObservation(item.id, "confirm")}>确认需要纠正</button> : <><a href={`/quiz?concept=${encodeURIComponent(item.conceptSlug)}&focus=${item.id}`}>针对这一点回练</a><button className="btn-ghost" disabled={!!resolving} onClick={() => void changeObservation(item.id, "resolve")}>我已解决</button></>}
        <button className="btn-ghost" disabled={!!resolving} onClick={() => void changeObservation(item.id, "dismiss")}>不是我的误解</button><a href={`/?concept=${encodeURIComponent(item.conceptSlug)}#message-${item.messageIndex}`}>返回原对话</a>
      </div>
    </article>)}
    <h2 style={{ fontSize: "1.15rem", marginTop: 24 }}>课堂反馈与待核对</h2>
    {feedbackError && <p role="alert">{feedbackError}<button className="btn-ghost" onClick={() => void load()}>重试</button></p>}
    {feedback.map(item => <article key={item.id} style={{ borderBottom: "1px solid var(--border-color)", padding: "1rem 0" }}>
      <strong>{item.role} · {item.label}</strong>
      <Markdown>{item.content}</Markdown>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}><a href={`/?concept=${encodeURIComponent(item.conceptSlug)}#message-${item.messageIndex}`}>返回原课堂</a><button className="btn-ghost" disabled={!!resolving} onClick={() => void resolve(item.id)}>{resolving === item.id ? "保存中..." : "标记已处理"}</button></div>
    </article>)}
    {!loading && !feedbackError && !feedback.length && <p>没有尚未处理的课堂反馈。</p>}
  </main>;
}
