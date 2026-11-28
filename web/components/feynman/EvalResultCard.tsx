"use client";

import type { EvalEvidence } from "@/lib/types";

interface Props {
  evalResult: EvalEvidence;
}

function DimensionBar({ label, score, evidence, missing }: {
  label: string;
  score: number;
  evidence: string;
  missing: string;
}) {
  return (
    <div style={{ marginBottom: "0.85rem" }}>
      <div style={{
        display: "flex",
        justifyContent: "space-between",
        marginBottom: 4,
        fontSize: "0.8rem",
      }}>
        <span style={{ fontWeight: 600 }}>{label}</span>
        <span style={{ color: "var(--text-secondary)" }}>{(score * 100).toFixed(0)}%</span>
      </div>
      <div style={{
        height: 6,
        background: "var(--bg-hover, #eee)",
        borderRadius: 3,
        overflow: "hidden",
        marginBottom: 4,
      }}>
        <div style={{
          height: "100%",
          width: `${score * 100}%`,
          background: score >= 0.7 ? "#7aaf8c" : score >= 0.5 ? "#e8937b" : "#c87a7a",
          transition: "width 0.3s",
        }} />
      </div>
      <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)", fontStyle: "italic" }}>
        "{evidence}"
      </div>
      {missing && (
        <div style={{ fontSize: "0.78rem", color: "#c87a7a", marginTop: 2 }}>
          ⚠ {missing}
        </div>
      )}
    </div>
  );
}

export default function EvalResultCard({ evalResult }: Props) {
  return (
    <div style={{
      background: "var(--bg-card, #fff)",
      border: "1px solid var(--border-color)",
      borderRadius: 8,
      padding: "1rem 1.25rem",
      marginTop: "0.5rem",
    }}>
      <div style={{
        fontFamily: "var(--font-display)",
        fontWeight: 700,
        fontSize: "0.95rem",
        marginBottom: "0.75rem",
        fontStyle: "italic",
        color: "var(--accent)",
      }}>
        📊 教学评价
      </div>
      <DimensionBar
        label="清晰度"
        score={evalResult.clarity.score}
        evidence={evalResult.clarity.evidence}
        missing={evalResult.clarity.missing}
      />
      <DimensionBar
        label="完整度"
        score={evalResult.completeness.score}
        evidence={evalResult.completeness.evidence}
        missing={evalResult.completeness.missing}
      />
      <DimensionBar
        label="深度"
        score={evalResult.depth.score}
        evidence={evalResult.depth.evidence}
        missing={evalResult.depth.missing}
      />
    </div>
  );
}
