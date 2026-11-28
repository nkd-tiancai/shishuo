"use client";

import { useRef, useState } from "react";
import TextbookSegmentModal from "@/components/common/TextbookSegmentModal";
import type { GoldenEggDraft } from "@/lib/types";
import { eggRewardMessage } from "@/lib/feynman-ui";

interface Props {
  draft: GoldenEggDraft;
  sessionId: string;
  lessonSlug: string;
  onSaved: () => void;
  onSavingChange?: (saving: boolean) => void;
}

export default function EggDraftCard({ draft, sessionId, lessonSlug, onSaved, onSavingChange }: Props) {
  const [content, setContent] = useState(draft.content);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [savedMessage, setSavedMessage] = useState("已生成金蛋");
  const [showRef, setShowRef] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savingRef = useRef(false);

  async function save() {
    if (savingRef.current || saved || !content.trim() || content.length > 200) return;
    savingRef.current = true;
    setSaving(true);
    onSavingChange?.(true);
    setError(null);
    try {
      const res = await fetch("/api/golden-eggs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, content }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "保存失败，请重试");
      setSaved(true);
      setSavedMessage(eggRewardMessage(data.reward));
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败，请重试");
    } finally {
      savingRef.current = false;
      setSaving(false);
      onSavingChange?.(false);
    }
  }

  return (
    <div style={{
      background: "var(--bg-card, #fff)",
      border: "1px solid var(--border-color)",
      borderRadius: 8,
      padding: "1rem 1.25rem",
      marginTop: "0.5rem",
    }}>
      <div style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexWrap: "wrap",
        gap: 8,
        marginBottom: "0.5rem",
      }}>
        <div style={{
          fontFamily: "var(--font-display)",
          fontWeight: 700,
          fontSize: "0.95rem",
          fontStyle: "italic",
          color: "var(--accent)",
        }}>
          🥚 知识金蛋草案
        </div>
        {draft.sourceRef && (
          <button
            onClick={() => setShowRef(true)}
            style={{
              border: "1px solid var(--border-color)",
              background: "var(--bg-hover, #f5f5f5)",
              padding: "2px 8px",
              borderRadius: 4,
              fontSize: "0.75rem",
              cursor: "pointer",
              color: "var(--accent)",
            }}
            title="查看教材原文"
          >
            📖 来源: {draft.sourceRef}
          </button>
        )}
      </div>
      <textarea
        aria-label="知识金蛋内容"
        aria-describedby="egg-content-hint"
        maxLength={200}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        disabled={saved || saving}
        style={{
          width: "100%",
          minHeight: 70,
          padding: "0.5rem 0.75rem",
          border: "1px solid var(--border-color)",
          borderRadius: 4,
          fontSize: "0.9rem",
          lineHeight: 1.6,
          fontFamily: "inherit",
          background: saved ? "var(--bg-hover, #f5f5f5)" : "transparent",
          color: "var(--text-primary)",
          resize: "vertical",
        }}
      />
      <div id="egg-content-hint" style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: 4 }}>
        用一句话保留最重要的理解 · {content.length}/200 字符
      </div>
      {error && <p role="alert" style={{ color: "#c33", marginTop: 8 }}>{error}</p>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
        <button
          onClick={save}
          disabled={saving || saved || !content.trim() || content.length > 200}
          className="btn-ghost"
          style={{ fontSize: "0.8rem" }}
        >
          {saved ? "✓ 已保存" : saving ? "保存中…" : "保存金蛋"}
        </button>
        {saved && (
          <span style={{ fontSize: "0.78rem", color: "var(--text-secondary)", alignSelf: "center" }}>
            {savedMessage}
          </span>
        )}
      </div>
      {showRef && draft.sourceRef && (
        <TextbookSegmentModal
          lessonSlug={lessonSlug}
          refId={draft.sourceRef}
          onClose={() => setShowRef(false)}
        />
      )}
    </div>
  );
}
