"use client";

import { useState, useEffect } from "react";
import Markdown from "@/app/components/Markdown";

interface Flashcard {
  question: string;
  answer: string;
  concept?: string;
  conceptSlug?: string;
  conceptTitle?: string;
}

export default function FlashcardsPage() {
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [flipped, setFlipped] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [course, setCourse] = useState("");

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch("/api/flashcards");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const slug = new URLSearchParams(location.search).get("concept") || "";
        setCourse(slug);
        setCards((data.cards || []).filter((card: Flashcard) => !slug || card.conceptSlug === slug));
        if (data.warnings?.length) setError(data.warnings.join("；"));
      } catch (e) {
        setError(e instanceof Error ? e.message : "加载失败");
      }
      setLoading(false);
    }
    load();
  }, []);

  function toggleFlip(i: number) {
    setFlipped((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i); else next.add(i);
      return next;
    });
  }

  if (loading) {
    return <div style={{ textAlign: "center", padding: "3rem", color: "var(--text-secondary)" }}>加载中...</div>;
  }

  return (
    <div style={{ maxWidth: 640, margin: "2rem auto", padding: "0 1.25rem" }}>
      <h1 style={{ fontFamily: "var(--font-display)", fontStyle: "italic", marginBottom: "0.5rem" }}>
        闪卡复习
      </h1>
      {course && <p><a href={`/course?concept=${encodeURIComponent(course)}`}>返回本课概览</a> · <a href="/flashcards">全部闪卡</a></p>}
      <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem", marginBottom: "1.5rem" }}>
        {error
          ? `加载失败：${error}`
          : cards.length === 0
          ? "还没有闪卡。下一节课结束后系统会自动生成。"
          : `${cards.length} 张闪卡 · 点击翻转查看答案`}
      </p>

      {cards.length === 0 && !error && (
        <div style={{ textAlign: "center", padding: "3rem", color: "var(--text-muted)" }}>
          上完课后点"下课"，系统会自动提取重要概念生成闪卡
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
        {cards.map((card, i) => (
          <article key={i}>
          <div
            role="button"
            tabIndex={0}
            aria-expanded={flipped.has(i)}
            onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleFlip(i); } }}
            onClick={() => toggleFlip(i)}
            style={{
              background: "var(--bg-card)", borderRadius: 8, padding: "1rem",
              border: "1px solid var(--border-color)", cursor: "pointer",
              minHeight: 80, display: "flex", alignItems: "center",
              justifyContent: "center", textAlign: "center",
              fontSize: "0.9rem", transition: "all 0.3s",
              userSelect: "none",
            }}
          >
            <div>
              <div style={{ fontWeight: 600, marginBottom: flipped.has(i) ? "0.5rem" : 0 }}>
                <Markdown>{card.question}</Markdown>
              </div>
              {card.conceptTitle && !flipped.has(i) && (
                <div style={{ fontSize: "0.68rem", color: "var(--text-muted)", marginTop: "0.35rem" }}>
                  {card.conceptTitle}{card.concept ? ` · ${card.concept}` : ""}
                </div>
              )}
              {flipped.has(i) && (
                <div style={{ color: "var(--text-secondary)", borderTop: "1px solid var(--border-color)", paddingTop: "0.5rem" }}>
                  <Markdown>{card.answer}</Markdown>
                </div>
              )}
            </div>
          </div>
          {card.conceptSlug && <p style={{ margin: "6px 0", fontSize: "0.85rem" }}><a href={`/course?concept=${encodeURIComponent(card.conceptSlug)}`}>回本课</a> · <a href={`/feynman?concept=${encodeURIComponent(card.conceptSlug)}&point=${encodeURIComponent(card.concept || card.conceptTitle || "")}`}>用费曼法复习此考点</a></p>}
          </article>
        ))}
      </div>
    </div>
  );
}
