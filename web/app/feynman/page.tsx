"use client";

import { useState, useEffect, useRef } from "react";
import FeynmanChat, { ChatItem } from "@/components/feynman/FeynmanChat";
import PetAvatar from "@/components/pet/PetAvatar";
import type { GrowthStage } from "@/lib/types";
import EvalResultCard from "@/components/feynman/EvalResultCard";
import EggDraftCard from "@/components/feynman/EggDraftCard";
import type {
  EvalEvidence,
  GoldenEggDraft,
  PetMessage,
} from "@/lib/types";
import { removeMessageById, pendingFeynmanRequest, finishFeynmanRequest } from "@/lib/feynman-ui";
import { getFeynmanUserMessages, MIN_FEYNMAN_USER_TURNS } from "@/lib/feynman-policy";
import { stripFeynmanReasoning } from "@/lib/feynman-sanitize";

interface ConceptOption {
  slug: string;
  title: string;
}

interface Concept {
  slug: string;
  title: string;
  professor: string;
}

type Phase = "select" | "chat" | "evaluated" | "ended";

export default function FeynmanPage() {
  const [concepts, setConcepts] = useState<Concept[]>([]);
  const [selectedSlug, setSelectedSlug] = useState("");
  const [knowledgePoint, setKnowledgePoint] = useState("");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [petName, setPetName] = useState("学习伙伴");
  const [petStage, setPetStage] = useState<GrowthStage>("larva");
  const [hasPet, setHasPet] = useState(false);
  const [petPersonality, setPetPersonality] = useState("curious");
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("select");
  const [evalResult, setEvalResult] = useState<EvalEvidence | null>(null);
  const [eggDraft, setEggDraft] = useState<GoldenEggDraft | null>(null);
  const [eggSaving, setEggSaving] = useState(false);
  const [endSummary, setEndSummary] = useState<{
    expGained: number;
    newExp: number;
    newLevel: number;
    eggCreated: boolean;
    evolution?: {
      triggered: boolean;
      fromLevel: number;
      toLevel: number;
      fromStage: string;
      toStage: string;
      growthReflection: string;
    } | null;
  } | null>(null);
  const loadingRef = useRef(false);

  async function loadConcepts() {
    setLibraryLoading(true);
    setLibraryError(null);
    try {
      const res = await fetch("/api/library");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "课程加载失败，请重试");
      const all: Concept[] = Object.values(data.knowledgeBases || {})
        .flatMap((kb) => (kb as { concepts: Concept[] }).concepts || []);
      setConcepts(all);
      const requested = new URLSearchParams(window.location.search).get("concept");
      setKnowledgePoint((new URLSearchParams(window.location.search).get("point") || "").slice(0, 200));
      setSelectedSlug((current) => all.some((c) => c.slug === current) ? current : all.some(c => c.slug === requested) ? requested! : all[0]?.slug || "");
      let activeId: string | null = null;
      try { activeId = localStorage.getItem("socratopia-feynman-active"); } catch {}
      {
        const query = activeId ? `id=${encodeURIComponent(activeId)}` : `resume=1${requested ? `&lessonSlug=${encodeURIComponent(requested)}` : ""}`;
        const response = await fetch(`/api/feynman/sessions?${query}`, { cache: "no-store" });
        if (!response.ok && response.status !== 404) throw new Error("上次费曼会话读取失败，请重试");
        const saved = response.ok ? (await response.json()).session : null;
        const point = new URLSearchParams(window.location.search).get("point");
        if (saved && saved.endedAt === null && (!requested || requested === saved.lessonSlug) && (!point || point === saved.knowledgePoint)) {
          setSessionId(saved.id); setSelectedSlug(saved.lessonSlug); setKnowledgePoint(saved.knowledgePoint || "");
          setPetName(saved.petName); setPetPersonality(saved.petPersonality);
          setMessages(saved.messages.filter((m: PetMessage) => m.content !== "(开始会话)"));
          setEvalResult(saved.evalSnapshot || null); setEggDraft(saved.goldenEggDraft || null);
          setPhase(saved.evalSnapshot ? "evaluated" : "chat");
        }
      }
    } catch (err) {
      setLibraryError(err instanceof Error ? err.message : "课程加载失败，请重试");
    } finally {
      setLibraryLoading(false);
    }
  }

  useEffect(() => {
    void loadConcepts();
    let active = true;
    fetch("/api/pet").then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "伙伴状态读取失败");
      if (active && data.pet) { setPetName(data.pet.hatchInfo.name); setPetPersonality(data.pet.hatchInfo.personality); setPetStage(data.derived.growthStage); setHasPet(true); }
    }).catch(error => { if (active) setError(error.message); });
    return () => { active = false; };
  }, []);

  async function startSession() {
    if (!selectedSlug || loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    setError(null);
    try {
      const requestId = pendingFeynmanRequest("opening", JSON.stringify([selectedSlug, knowledgePoint]));
      const res = await fetch("/api/feynman/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lessonSlug: selectedSlug, knowledgePoint: knowledgePoint || undefined, requestId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "创建会话失败");
      try { localStorage.setItem("socratopia-feynman-active", data.sessionId); } catch {}
      finishFeynmanRequest("opening", requestId);
      setSessionId(data.sessionId);
      setPetName(data.petName);
      setPetPersonality(data.petPersonality);
      setMessages([
        {
          id: "init",
          role: "pet",
          content: stripFeynmanReasoning(data.petOpeningQuestion),
          timestamp: Date.now(),
        },
      ]);
      setPhase("chat");
    } catch (err) {
      setError(err instanceof Error ? err.message : "未知错误");
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }

  async function sendMessage(content: string) {
    if (!sessionId || loadingRef.current || phase !== "chat") return false;
    loadingRef.current = true;
    setLoading(true);
    setError(null);
    // 立即添加用户消息
    const userItem: ChatItem = {
      id: `u-${Date.now()}`,
      role: "user",
      content,
      timestamp: Date.now(),
    };
    setMessages((prev) => [...prev, userItem]);
    try {
      const requestId = pendingFeynmanRequest(sessionId, content);
      const res = await fetch(
        `/api/feynman/sessions/${sessionId}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content, requestId }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "发送失败");
      finishFeynmanRequest(sessionId, requestId);
      setMessages((prev) => [
        ...prev,
        {
          id: data.petMessageId || `p-${Date.now()}`,
          role: "pet",
          content: stripFeynmanReasoning(data.petReply),
          timestamp: Date.now(),
        },
      ]);
      return true;
    } catch (err) {
      setMessages((prev) => removeMessageById(prev, userItem.id));
      setError(err instanceof Error ? err.message : "未知错误");
      return false;
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }

  async function evaluate() {
    if (!sessionId || loadingRef.current || userTurns < MIN_FEYNMAN_USER_TURNS) return;
    loadingRef.current = true;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/feynman/sessions/${sessionId}/evaluate`,
        { method: "POST" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "评价失败");
      setEvalResult(data.eval);
      setEggDraft(data.goldenEggDraft);
      setPhase("evaluated");
    } catch (err) {
      setError(err instanceof Error ? err.message : "未知错误");
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }

  async function endSession() {
    if (!sessionId || loadingRef.current || eggSaving || phase !== "evaluated") return;
    loadingRef.current = true;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/feynman/sessions/${sessionId}/end`,
        { method: "POST" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "结束失败");
      setEndSummary({
        expGained: data.expGained ?? 0,
        newExp: data.newExp ?? 0,
        newLevel: data.newLevel ?? 0,
        eggCreated: data.eggCreated ?? false,
        evolution: data.evolution ?? null,
      });
      setPhase("ended");
    } catch (err) {
      setError(err instanceof Error ? err.message : "未知错误");
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }

  function reset() {
    setSessionId(null);
    setMessages([]);
    setEvalResult(null);
    setEggDraft(null);
    setEndSummary(null);
    setPhase("select");
    setError(null);
  }

  const userTurns = getFeynmanUserMessages(messages).length;

  // ── 渲染 ──

  if (phase === "select") {
    return (
      <div style={{
        flex: 1,
        width: "100%", maxWidth: 780,
        margin: "0 auto",
        padding: "1.5rem",
      }}>
        <div className="companion-intro"><PetAvatar species="dragon" stage={petStage} size={170} animated /><div><h1 style={{
          fontFamily: "var(--font-display)",
          fontStyle: "italic",
          fontSize: "1.8rem",
          color: "var(--accent)",
          marginBottom: "0.5rem",
        }}>
          费曼复习
        </h1>
        <p>{petName} · {hasPet ? "你的复习伙伴" : "访客伙伴"}</p>
        <a href="/pet">{hasPet ? "查看成长记录" : "查看领养进度"}</a></div></div>
        {libraryLoading ? (
          <p role="status">正在加载课程…</p>
        ) : libraryError ? (
          <div role="alert">
            <p>{libraryError}</p>
            <button onClick={loadConcepts} className="btn-ghost">重新加载课程</button>
          </div>
        ) : concepts.length === 0 ? (
          <p style={{ color: "var(--text-muted)" }}>暂无课程，请先<a href="/import">导入教材</a></p>
        ) : (
          <>
            <label htmlFor="feynman-concept" style={{ display: "block", marginBottom: 8, fontSize: "0.85rem" }}>
              选择课程
            </label>
            <select
              id="feynman-concept"
              disabled={loading}
              value={selectedSlug}
                onChange={(e) => { setSelectedSlug(e.target.value); setKnowledgePoint(""); }}
              className="chapter-select"
              style={{ width: "100%", marginBottom: 16 }}
            >
              {concepts.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.title} ({c.professor})
                </option>
              ))}
            </select>
            {knowledgePoint && <p style={{ margin: "8px 0" }}>本次复习考点：{knowledgePoint}</p>}
            <button
              onClick={startSession}
              disabled={loading || !selectedSlug}
              className="btn-ghost"
            >
              {loading ? "启动中…" : "开始复习"}
            </button>
          </>
        )}
        {error && (
          <p style={{ color: "#c33", marginTop: 16 }}>⚠ {error}</p>
        )}
      </div>
    );
  }

  if (phase === "ended" && endSummary) {
    return (
      <div style={{
        flex: 1,
        maxWidth: 640,
        margin: "0 auto",
        padding: "3rem 1.5rem",
      }}>
        <h1 style={{
          fontFamily: "var(--font-display)",
          fontStyle: "italic",
          color: "var(--accent)",
          marginBottom: "1rem",
        }}>
          ✅ 复习结束
        </h1>
        <div style={{
          background: "var(--bg-card, #fff)",
          border: "1px solid var(--border-color)",
          borderRadius: 8,
          padding: "1.25rem",
        }}>
          {endSummary.expGained > 0 ? (
            <p>
              获得经验 <strong>+{endSummary.expGained}</strong>，当前 Lv.{endSummary.newLevel}
            </p>
          ) : endSummary.newLevel > 0 ? (
            <p>本次复习奖励已计入，当前 Lv.{endSummary.newLevel}</p>
          ) : (
            <p style={{ color: "var(--text-secondary)" }}>
              未领养宠物，不发放经验。<a href="/pet" style={{ color: "var(--accent)" }}>领养宠物</a>
            </p>
          )}
          {endSummary.eggCreated && (
            <p>📦 已生成知识金蛋</p>
          )}
        </div>

        {endSummary.evolution?.triggered && (
          <div style={{
            background: "linear-gradient(135deg, rgba(255,215,0,0.12), rgba(212,165,116,0.08))",
            border: "2px solid rgba(255,215,0,0.4)",
            borderRadius: 10,
            padding: "1.25rem",
            marginTop: 16,
          }}>
            <div style={{
              fontFamily: "var(--font-display)",
              fontStyle: "italic",
              fontSize: "1.1rem",
              color: "var(--accent)",
              marginBottom: 8,
            }}>
              ✨ 萌宠进化了！
            </div>
            <div style={{ fontSize: "0.9rem", marginBottom: 8 }}>
              Lv.{endSummary.evolution.fromLevel}({endSummary.evolution.fromStage})
              {" → "}
              Lv.{endSummary.evolution.toLevel}({endSummary.evolution.toStage})
            </div>
            <div style={{
              fontStyle: "italic",
              color: "var(--text-primary)",
              lineHeight: 1.6,
              padding: "0.5rem 0.85rem",
              background: "rgba(255,255,255,0.5)",
              borderRadius: 6,
            }}>
              "{endSummary.evolution.growthReflection}"
            </div>
          </div>
        )}

        <button
          onClick={reset}
          className="btn-ghost"
          style={{ marginTop: 16 }}
        >
          再来一次
        </button>
      </div>
    );
  }

  return (
    <div className="feynman-session">
      <header style={{
        padding: "0.75rem 1.25rem",
        borderBottom: "1px solid var(--border-color)",
        background: "var(--bg-header)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexWrap: "wrap",
        gap: 8,
        flexShrink: 0,
      }}>
        <div>
          <div style={{
            fontFamily: "var(--font-display)",
            fontWeight: 700,
            fontSize: "0.95rem",
            fontStyle: "italic",
          }}>
            {petName} · 反向课堂
          </div>
          <div style={{ fontSize: "0.7rem", color: "var(--text-secondary)" }}>
            {phase === "evaluated" ? "评价已完成 · 可保存金蛋，再结束复习" : `讲解 ${userTurns}/${MIN_FEYNMAN_USER_TURNS} 次 · 用自己的话解释，再举一个例子`}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {phase === "chat" && (
            <button
              onClick={evaluate}
              disabled={loading || userTurns < MIN_FEYNMAN_USER_TURNS}
              className="btn-ghost"
              style={{ fontSize: "0.78rem" }}
            >
              📊 我讲清楚了，评价讲解
            </button>
          )}
          <button
            onClick={endSession}
            disabled={loading || eggSaving || phase !== "evaluated"}
            className="btn-ghost"
            style={{ fontSize: "0.78rem" }}
          >
            结束复习
          </button>
        </div>
      </header>

      <FeynmanChat
        key={sessionId || selectedSlug}
        draftKey={selectedSlug}
        petName={petName}
        petPersonality={petPersonality}
        petStage={petStage}
        messages={messages}
        loading={loading}
        locked={phase === "evaluated" || phase === "ended"}
        onSend={sendMessage}
        onEnd={endSession}
        canEnd={phase === "evaluated" && !eggSaving}
      />

      {evalResult && (
        <div style={{ padding: "0 1.5rem 1rem" }}>
          <EvalResultCard evalResult={evalResult} />
        </div>
      )}

      {eggDraft && sessionId && (
        <div style={{ padding: "0 1.5rem 1rem" }}>
          <EggDraftCard
            draft={eggDraft}
            sessionId={sessionId}
            lessonSlug={selectedSlug}
            onSaved={() => {}}
            onSavingChange={setEggSaving}
          />
        </div>
      )}

      {error && (
        <div style={{
          padding: "0.5rem 1.25rem",
          background: "#fee",
          color: "#c33",
          fontSize: "0.85rem",
          borderTop: "1px solid #fcc",
        }}>
          ⚠ {error}
        </div>
      )}
    </div>
  );
}
