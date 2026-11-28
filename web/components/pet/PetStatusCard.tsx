"use client";

import PetAvatar from "./PetAvatar";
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

interface Props {
  pet: PetState;
  derived: Derived;
}

const PERSONALITY_LABEL: Record<string, string> = {
  curious: "好奇型",
  patient: "耐心型",
  playful: "活泼型",
  wise: "思辨型",
};

const STAGE_LABEL: Record<GrowthStage, string> = {
  larva: "幼体期",
  juvenile: "成长期",
  adult: "成年期",
  enlightened: "开悟期",
};

export default function PetStatusCard({ pet, derived }: Props) {
  return (
    <div style={{
      borderBottom: "1px solid var(--border-color)",
      padding: "1.5rem 0",
      display: "flex",
      flexWrap: "wrap",
      gap: "1.5rem",
      alignItems: "center",
    }}>
      <PetAvatar
        species={pet.hatchInfo.species}
        stage={derived.growthStage}
        size={190}
        animated
      />
      <div style={{ flex: "1 1 240px", minWidth: 0 }}>
        <div style={{
          fontFamily: "var(--font-display)",
          fontSize: "1.4rem",
          fontWeight: 700,
          color: "var(--accent)",
          fontStyle: "italic",
          marginBottom: 4,
          overflowWrap: "anywhere",
        }}>
          {pet.hatchInfo.name}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, fontSize: "0.85rem", color: "var(--text-secondary)", marginBottom: 12 }}>
          <span>Lv.{derived.level}</span>
          <span>{STAGE_LABEL[derived.growthStage]}</span>
          <span>{PERSONALITY_LABEL[pet.hatchInfo.personality]}</span>
        </div>

        <div style={{ marginBottom: 6, fontSize: "0.78rem", color: "var(--text-secondary)" }}>
          累计经验：{pet.experience}
          <br />
          {derived.progress.nextLevel
            ? `本级进度：${derived.progress.current} / ${derived.progress.required} (下一级 Lv.${derived.progress.nextLevel})`
            : "已满级，继续积累知识金蛋吧！"}
        </div>
        <div role="progressbar" aria-label="萌宠升级进度" aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={Math.round(derived.progress.percentage * 100)} style={{
          height: 8,
          background: "var(--bg-hover, #eee)",
          borderRadius: 4,
          overflow: "hidden",
          marginBottom: 12,
        }}>
          <div style={{
            height: "100%",
            width: `${derived.progress.percentage * 100}%`,
            background: "#4d9089",
            transition: "width 0.4s",
          }} />
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 16, fontSize: "0.85rem" }}>
          <div>
            <div style={{ color: "var(--text-muted)", fontSize: "0.7rem" }}>金蛋</div>
            <div style={{ fontWeight: 600 }}>🥚 {derived.eggCount}</div>
          </div>
          <div>
            <div style={{ color: "var(--text-muted)", fontSize: "0.7rem" }}>破壳</div>
            <div style={{ fontWeight: 600 }}>
              {new Date(pet.hatchInfo.hatchedAt).toLocaleDateString()}
            </div>
          </div>
          <div>
            <div style={{ color: "var(--text-muted)", fontSize: "0.7rem" }}>进化</div>
            <div style={{ fontWeight: 600 }}>{pet.evolutions.length} 次</div>
          </div>
        </div>
        <details style={{ marginTop: 16, fontSize: 13 }}><summary>成长与学习记录</summary><p>金蛋生成 +10；首次编辑 +5；有效讲解评价后结束复习 +20。成长经验不是知识掌握度。</p></details>
      </div>
    </div>
  );
}
