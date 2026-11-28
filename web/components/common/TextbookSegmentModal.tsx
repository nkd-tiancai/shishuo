"use client";

import { useEffect, useState } from "react";

interface Props {
  lessonSlug: string;
  refId: string;
  onClose: () => void;
}

export default function TextbookSegmentModal({ lessonSlug, refId, onClose }: Props) {
  const [content, setContent] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setContent(null);
    fetch("/api/textbook/verify-ref", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lessonSlug, ref: refId }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        setLoading(false);
        if (d.valid && d.content) {
          setContent(d.content);
        } else {
          setError("引用编号无效或加载失败");
        }
      })
      .catch((e) => {
        if (cancelled) return;
        setLoading(false);
        setError(e instanceof Error ? e.message : "加载失败");
      });
    return () => { cancelled = true; };
  }, [lessonSlug, refId]);

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.4)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--bg-card, #fff)",
          borderRadius: 8,
          padding: "1.5rem 1.75rem",
          maxWidth: 560,
          width: "90%",
          maxHeight: "80vh",
          overflow: "auto",
          border: "1px solid var(--border-color)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
          <h3 style={{ margin: 0, fontSize: "1rem", fontFamily: "var(--font-display)" }}>
            教材原文 · 段落 {refId}
          </h3>
          <button
            onClick={onClose}
            style={{
              border: "none",
              background: "transparent",
              cursor: "pointer",
              fontSize: "1.2rem",
              color: "var(--text-secondary)",
            }}
          >
            ×
          </button>
        </div>
        {loading && <p style={{ color: "var(--text-secondary)" }}>加载中…</p>}
        {error && <p style={{ color: "#c33" }}>{error}</p>}
        {content && (
          <div
            style={{
              fontSize: "0.9rem",
              lineHeight: 1.7,
              color: "var(--text-primary)",
              whiteSpace: "pre-wrap",
            }}
          >
            {content}
          </div>
        )}
      </div>
    </div>
  );
}
