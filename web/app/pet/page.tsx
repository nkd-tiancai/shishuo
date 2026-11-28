"use client";

import { useEffect, useState } from "react";
import HatchRitual from "@/components/pet/HatchRitual";
import PetStatusCard from "@/components/pet/PetStatusCard";
import PetAvatar from "@/components/pet/PetAvatar";
import type { PetState, GrowthStage } from "@/lib/types";

interface Derived {
  level: number;
  growthStage: GrowthStage;
  progress: {
    current: number;
    required: number;
    percentage: number;
    nextLevel: number | null;
  };
  eggCount: number;
}

export default function PetPage() {
  const [pet, setPet] = useState<PetState | null>(null);
  const [derived, setDerived] = useState<Derived | null>(null);
  const [eligibility, setEligibility] = useState<{
    canHatch: boolean;
    reason: string;
    learnedCount: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const petRes = await fetch("/api/pet", { cache: "no-store" });
      const petData = await petRes.json();
      if (!petRes.ok) throw new Error(petData?.error || "萌宠状态加载失败");
      setPet(petData.pet);
      setDerived(petData.derived ?? null);
      if (petData.pet) {
        setEligibility(null);
      } else {
        const eligRes = await fetch("/api/pet/eligibility", { cache: "no-store" });
        const eligData = await eligRes.json();
        if (!eligRes.ok) throw new Error(eligData?.error || "领养资格加载失败");
        setEligibility(eligData);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  if (loading) {
    return (
      <div style={{ padding: "3rem 1.5rem", textAlign: "center", color: "var(--text-muted)" }}>
        加载中…
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: "3rem 1.5rem", textAlign: "center", color: "#c33" }}>
        <p role="alert">⚠ {error}</p>
        <button type="button" onClick={load} className="btn-ghost">重新加载</button>
      </div>
    );
  }

  // 已领养 → 状态卡
  if (pet && derived) {
    return (
      <div style={{ flex: 1, width: "100%", minWidth: 0, maxWidth: 720, margin: "0 auto", padding: "2rem 1.5rem" }}>
        <h1 style={{
          fontFamily: "var(--font-display)",
          fontStyle: "italic",
          fontSize: "1.5rem",
          color: "var(--accent)",
          marginBottom: "1.5rem",
        }}>
          我的学习伙伴
        </h1>
        <PetStatusCard pet={pet} derived={derived} />

        <div style={{ marginTop: "1.5rem", display: "flex", gap: 12, flexWrap: "wrap" }}>
          <a href="/feynman" className="btn-ghost" style={{ textDecoration: "none" }}>
            一起复习
          </a>
          {pet.evolutions.length > 0 && (
            <details style={{ flex: "1 1 280px", minWidth: 0 }}>
              <summary style={{ cursor: "pointer", padding: "0.5rem 0.85rem", background: "var(--bg-card, #fff)", border: "1px solid var(--border-color)", borderRadius: 6 }}>
                📜 成长记录 ({pet.evolutions.length} 次进化)
              </summary>
              <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 8 }}>
                {pet.evolutions.map((e) => (
                  <div key={e.id} style={{
                    padding: "0.6rem 0.85rem",
                    background: "var(--bg-card, #fff)",
                    border: "1px solid var(--border-color)",
                    borderRadius: 6,
                    fontSize: "0.85rem",
                  }}>
                    <div style={{ color: "var(--text-secondary)", fontSize: "0.75rem" }}>
                      Lv.{e.fromLevel} → Lv.{e.toLevel} · {new Date(e.createdAt).toLocaleString()}
                    </div>
                    <div style={{ marginTop: 4, lineHeight: 1.6 }}>"{e.growthReflection}"</div>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      </div>
    );
  }

  // 未领养 → 破壳仪式
  if (eligibility?.canHatch) {
    return (
      <HatchRitual learnedCount={eligibility.learnedCount} onComplete={load} />
    );
  }

  // 课程数不够
  if (eligibility?.reason === "not-enough-lessons") {
    const need = 3 - eligibility.learnedCount;
    return (
      <div style={{ maxWidth: 560, margin: "3rem auto", padding: "2rem 1.5rem", textAlign: "center" }}>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 12 }}><PetAvatar species="dragon" stage="larva" size={190} animated /></div>
        <h1 style={{
          fontFamily: "var(--font-display)",
          fontStyle: "italic",
          fontSize: "1.4rem",
          color: "var(--accent)",
          marginBottom: "0.5rem",
        }}>
          萌宠尚未苏醒
        </h1>
        <p style={{ color: "var(--text-secondary)", marginBottom: 16 }}>
          你的学习伙伴还在蛋里等待。
          <br />
          再完成 <strong style={{ color: "var(--accent)" }}>{need}</strong> 节课，它就会破壳而出。
        </p>
        <p style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>
          当前进度：{eligibility.learnedCount} / 3
        </p>
        <a
          href="/"
          className="btn-ghost"
          style={{ textDecoration: "none", display: "inline-block", marginTop: 12 }}
        >
          去上课
        </a>
        <p><a href="/feynman">先和访客伙伴复习</a></p>
      </div>
    );
  }

  return (
    <div style={{ padding: "3rem 1.5rem", textAlign: "center" }}>
      <p>暂时无法读取萌宠状态。</p>
      <button type="button" onClick={load} className="btn-ghost">重新加载</button>
    </div>
  );
}
