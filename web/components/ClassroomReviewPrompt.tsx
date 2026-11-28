"use client";
import { useEffect, useState } from "react";
import type { LearningObservation } from "@/lib/learning-observations";
export default function ClassroomReviewPrompt({ conceptSlug, messageCount, disabled, onPractice }: { conceptSlug: string; messageCount: number; disabled: boolean; onPractice: () => void }) {
  const [items, setItems] = useState<LearningObservation[]>([]), [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    fetch(`/api/observations?concept=${encodeURIComponent(conceptSlug)}`).then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error); if (live) { setItems(data.observations); setError(""); } }).catch(e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [conceptSlug, messageCount]);
  const offer = items.find(item => item.messageCount === messageCount && item.practiceReady && !item.practiceSkipped);
  const pending = items.filter(item => item.misconceptionStatus === "pending").length;
  async function skip() {
    if (!offer) return;
    try {
      const response = await fetch("/api/observations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: offer.id, action: "skip-practice" }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error);
      setItems(rows => rows.map(item => item.id === offer.id ? data.observation : item));
    } catch (e) { setError((e as Error).message); }
  }
  return <div style={{ fontSize: "0.8rem" }}>
    {error && <p role="alert">复习提示：{error}</p>}
    {pending > 0 && <p><a href={`/review?concept=${encodeURIComponent(conceptSlug)}`}>本课有 {pending} 个理解问题待你确认</a></p>}
    {offer && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}><span>这一点要试一道题吗？</span><button className="btn-ghost" disabled={disabled} onClick={onPractice}>做一道题</button><button className="btn-ghost" disabled={disabled} onClick={() => void skip()}>跳过，继续课堂</button></div>}
  </div>;
}
