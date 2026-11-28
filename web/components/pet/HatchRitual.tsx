"use client";

import { useState } from "react";
import PetAvatar from "./PetAvatar";
import type { Personality, Species } from "@/lib/types";

interface Props {
  learnedCount: number;
  onComplete: () => void | Promise<void>;
}

const PERSONALITIES: Array<{ value: Personality; label: string; emoji: string; desc: string }> = [
  { value: "curious", label: "好奇宝宝", emoji: "🌟", desc: "爱问'为什么'，跳跃式追问" },
  { value: "patient", label: "耐心老师", emoji: "🌿", desc: "细致耐心，追根究底" },
  { value: "playful", label: "活泼小鬼", emoji: "🎈", desc: "俏皮比喻，贴近生活" },
  { value: "wise", label: "智慧老者", emoji: "📚", desc: "追问本质，富有哲理" },
];

export default function HatchRitual({ learnedCount, onComplete }: Props) {
  const [name, setName] = useState("");
  const [personality, setPersonality] = useState<Personality>("curious");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/pet/hatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          species: "dragon" as Species,
          personality,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "领养失败");
      await onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : "未知错误");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={(event) => { event.preventDefault(); void submit(); }} aria-busy={submitting} style={{
      maxWidth: 640,
      margin: "2rem auto",
      padding: "2rem 1.5rem",
      width: "100%",
    }}>
      <div style={{ textAlign: "center", marginBottom: "1.5rem" }}>
        <div style={{ display: "inline-block" }}>
          <PetAvatar species="dragon" stage="larva" size={180} animated />
        </div>
        <h1 style={{
          fontFamily: "var(--font-display)",
          fontStyle: "italic",
          fontSize: "1.6rem",
          color: "var(--accent)",
          margin: "0.5rem 0 0.25rem",
        }}>
          认识你的学习伙伴
        </h1>
        <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem" }}>
          完成 {learnedCount} 节课的学习，一颗属于你的蛋出现了。
          <br />
          为它取名，挑选性格，让它成为你专属的复习伙伴。
        </p>
      </div>

      <div style={{ marginBottom: "1.25rem" }}>
        <label htmlFor="pet-name" style={{ display: "block", marginBottom: 6, fontSize: "0.85rem", fontWeight: 600 }}>
          给它取个名字 (1-20 字符)
        </label>
        <input
          id="pet-name"
          type="text"
          required
          disabled={submitting}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={20}
          placeholder="例如：小智、阿龙"
          style={{
            width: "100%",
            padding: "0.55rem 0.85rem",
            border: "1px solid var(--border-color)",
            borderRadius: 6,
            fontSize: "0.95rem",
            fontFamily: "inherit",
            background: "var(--bg-card, #fff)",
            color: "var(--text-primary)",
          }}
        />
      </div>

      <div style={{ marginBottom: "1.5rem" }}>
        <label style={{ display: "block", marginBottom: 8, fontSize: "0.85rem", fontWeight: 600 }}>
          选择性格
        </label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {PERSONALITIES.map((p) => (
            <button
              key={p.value}
              type="button"
              aria-pressed={personality === p.value}
              onClick={() => setPersonality(p.value)}
              disabled={submitting}
              style={{
                padding: "0.65rem 0.85rem",
                border: `2px solid ${personality === p.value ? "var(--accent)" : "var(--border-color)"}`,
                borderRadius: 6,
                background: personality === p.value ? "var(--bg-hover, #faf5ee)" : "var(--bg-card, #fff)",
                cursor: "pointer",
                textAlign: "left",
                transition: "all 0.15s",
              }}
            >
              <div style={{ fontSize: "0.92rem", fontWeight: 600 }}>
                {p.emoji} {p.label}
              </div>
              <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: 2 }}>
                {p.desc}
              </div>
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p role="alert" style={{ color: "#c33", marginBottom: 12, fontSize: "0.85rem" }}>
          ⚠ {error}
        </p>
      )}

      <button
        type="submit"
        disabled={!name.trim() || submitting}
        className="btn-ghost"
        style={{ width: "100%", fontSize: "0.95rem" }}
      >
        {submitting ? "破壳中…" : "🐣 完成领养"}
      </button>
    </form>
  );
}
