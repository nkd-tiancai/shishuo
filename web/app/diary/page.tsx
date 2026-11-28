"use client";

import { useState, useEffect } from "react";
import Markdown from "@/app/components/Markdown";

export default function DiaryPage() {
  const [entries, setEntries] = useState<Array<{ date: string; content: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [selectedMonth, setSelectedMonth] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch("/api/diary");
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "历史日记读取失败");
        setEntries(data.entries || []);
        if (data.entries?.length > 0) {
          setSelectedMonth(data.entries[0].date.slice(0, 7));
        }
      } catch (error) { setError((error as Error).message); }
      setLoading(false);
    }
    load();
  }, []);

  const handleDelete = async (date: string) => {
    if (!confirm("删除这篇日记？")) return;
    setDeleting(date);
    try {
      const res = await fetch(`/api/diary?date=${encodeURIComponent(date)}`, { method: "DELETE" });
      if (res.ok) {
        setEntries((prev) => prev.filter((e) => e.date !== date));
      }
    } finally {
      setDeleting(null);
    }
  };

  const months = [...new Set(entries.map((e) => e.date.slice(0, 7)))];
  const filtered = selectedMonth
    ? entries.filter((e) => e.date.startsWith(selectedMonth))
    : entries;

  if (loading) {
    return <div style={{ textAlign: "center", padding: "3rem", color: "var(--text-secondary)" }}>加载中...</div>;
  }

  return (
    <div style={{ maxWidth: 680, margin: "2rem auto", padding: "0 1.25rem" }}>
      <h1 style={{ fontFamily: "var(--font-display)", fontStyle: "italic", marginBottom: "0.5rem" }}>
        历史日记
      </h1>
      <p><a href="/notes">Obsidian 笔记连接</a> · <a href="/library">本课整理与导出</a></p>
      {error && <p role="alert">{error}</p>}
      <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem", marginBottom: "1.5rem" }}>
        {error ? "记录暂时无法加载" : entries.length === 0
          ? "暂无历史日记"
          : `${entries.length} 篇日记 · AI 基于你的课堂表现撰写`}
      </p>

      {months.length > 1 && (
        <div style={{ display: "flex", gap: "0.5rem", marginBottom: "1rem", flexWrap: "wrap" }}>
          {months.map((m) => (
            <button
              key={m}
              onClick={() => setSelectedMonth(m)}
              style={{
                padding: "0.3rem 0.7rem", borderRadius: 99, border: "1px solid var(--border-color)",
                background: m === selectedMonth ? "var(--accent)" : "transparent",
                color: m === selectedMonth ? "#fff" : "var(--text-secondary)",
                fontSize: "0.78rem", cursor: "pointer",
              }}
            >
              {m}
            </button>
          ))}
        </div>
      )}

      {error ? null : filtered.length === 0 ? (
        <div style={{ textAlign: "center", padding: "3rem", color: "var(--text-muted)" }}>
          暂无记录
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          {filtered.map((entry, i) => (
            <div
              key={i}
              style={{
                background: "var(--bg-card)", borderRadius: 8, padding: "1rem 1.2rem",
                border: "1px solid var(--border-color)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
                <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                  {entry.date}
                </div>
                <button
                  onClick={() => handleDelete(entry.date)}
                  disabled={deleting === entry.date}
                  style={{
                    fontSize: "0.7rem", color: "var(--text-muted)", background: "none",
                    border: "none", cursor: deleting === entry.date ? "wait" : "pointer",
                    padding: "0.1rem 0.3rem",
                  }}
                >
                  {deleting === entry.date ? "删除中…" : "删除"}
                </button>
              </div>
              <details style={{ fontSize: "0.85rem", lineHeight: 1.7 }}><summary>查看完整记录</summary><Markdown>{entry.content}</Markdown></details>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
