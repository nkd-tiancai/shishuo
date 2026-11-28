"use client";

import { useState, useRef, useEffect } from "react";
import { stripFeynmanReasoning } from "@/lib/feynman-sanitize";
import PetAvatar from "@/components/pet/PetAvatar";
import Markdown from "@/app/components/Markdown";
import type { GrowthStage } from "@/lib/types";

export interface ChatItem {
  id: string;
  role: "pet" | "user";
  content: string;
  timestamp: number;
}

interface Props {
  draftKey?: string;
  petName: string;
  petPersonality: string;
  petStage?: GrowthStage;
  messages: ChatItem[];
  loading: boolean;
  locked?: boolean;  // FIX-5: 评价后锁定
  onSend: (content: string) => Promise<boolean>;
  onEnd: () => void;
  canEnd?: boolean;
}

function splitPetBubbles(content: string): string[] {
  const clean = stripFeynmanReasoning(content);
  const parts = clean
    .split(/\n{2,}|\r?\n(?=[（(【\[]|[^，。！？!?]{1,24}[：:])/)
    .map((part) => part.trim())
    .filter(Boolean);

  return parts.length > 0 ? parts : [clean || "我刚才走神了，我们回到这节课：你能先用自己的话讲一遍核心概念吗？"];
}

export default function FeynmanChat({
  draftKey,
  petName,
  petStage = "larva",
  locked = false,
  messages,
  loading,
  onSend,
  onEnd,
  canEnd = false,
}: Props) {
  const [input, setInput] = useState("");
  const draftStorageKey = draftKey ? `socratopia-draft:feynman:${draftKey}` : "";
  useEffect(() => {
    if (!draftStorageKey) return;
    try { setInput(localStorage.getItem(draftStorageKey) || ""); } catch {}
  }, [draftStorageKey]);

  function changeInput(value: string) {
    setInput(value);
    if (draftStorageKey) {
      try { localStorage.setItem(draftStorageKey, value); } catch {}
    }
  }
  const sendingRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = containerRef.current;
    if (element) element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  async function submit() {
    if (!input.trim() || loading || locked || sendingRef.current) return;
    sendingRef.current = true;
    const text = input;
    try {
      if (await onSend(text.trim())) {
        if (draftStorageKey) {
          try { if (localStorage.getItem(draftStorageKey) === text) localStorage.removeItem(draftStorageKey); } catch {}
        }
        setInput((current) => current === text ? "" : current);
      }
    } finally {
      sendingRef.current = false;
    }
  }

  const petPortrait = <PetAvatar species="dragon" stage={petStage} size={44} />;

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 180 }}>
      <div
        ref={containerRef}
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          padding: "1.25rem 1.5rem",
          display: "flex",
          flexDirection: "column",
          gap: "0.85rem",
        }}
      >
        {messages.length === 0 && (
          <div style={{ textAlign: "center", color: "var(--text-muted)", marginTop: "3rem" }}>
            <div style={{ display: "flex", justifyContent: "center" }}><PetAvatar species="dragon" stage={petStage} size={130} animated /></div>
            <p>开始和 {petName} 一起复习吧</p>
          </div>
        )}
        {messages.map((m) =>
          m.role === "pet" ? (
            <div key={m.id} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
              <div style={{
                width: 44, height: 44,
                background: "var(--bg-hover, #eee)",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: "1.2rem", flexShrink: 0,
              }}>{petPortrait}</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6, maxWidth: "75%" }}>
                {splitPetBubbles(m.content).map((part, index) => (
                  <div
                    key={`${m.id}-${index}`}
                    style={{
                      background: "var(--bg-card, #fff)",
                      border: "1px solid var(--border-color)",
                      borderRadius: "0.65rem",
                      padding: "0.65rem 0.95rem",
                      fontSize: "0.92rem",
                      lineHeight: 1.65,
                      whiteSpace: "pre-wrap",
                      overflowWrap: "anywhere",
                      animation: "feynman-bubble-in 180ms ease-out both",
                      animationDelay: `${Math.min(index * 120, 360)}ms`,
                    }}
                  >
                    {index === 0 && (
                      <span style={{ fontWeight: 600, color: "var(--accent)" }}>{petName}：</span>
                    )}
                    <Markdown>{part}</Markdown>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div key={m.id} style={{ display: "flex", gap: 8, alignItems: "flex-start", justifyContent: "flex-end" }}>
              <div style={{
                background: "var(--accent, #d4a574)",
                color: "#fff",
                borderRadius: "0.65rem",
                padding: "0.65rem 0.95rem",
                maxWidth: "75%",
                fontSize: "0.92rem",
                lineHeight: 1.65,
                whiteSpace: "pre-wrap",
                overflowWrap: "anywhere",
              }}>
                <Markdown>{m.content}</Markdown>
              </div>
            </div>
          )
        )}
        {loading && (
          <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
            <div style={{
              width: 44, height: 44,
              background: "var(--bg-hover, #eee)",
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: "1.2rem", flexShrink: 0,
            }}>{petPortrait}</div>
            <div className="msg-bubble" style={{
              background: "var(--bg-card, #fff)",
              border: "1px solid var(--border-color)",
              borderRadius: "0.65rem",
              padding: "0.65rem 0.95rem",
            }}>
              <div className="typing-dots"><span /><span /><span /></div>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <style jsx>{`
        @keyframes feynman-bubble-in {
          from {
            opacity: 0;
            transform: translateY(4px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>

      <div style={{
        display: "flex",
        gap: 8,
        padding: "0.85rem 1.25rem",
        borderTop: "1px solid var(--border-color)",
        background: "var(--bg-header, #fafafa)",
      }}>
        <textarea
          aria-label="你的讲解"
          value={locked ? "已评价，对话已锁定；请保存金蛋或结束会话" : input}
          onChange={(e) => changeInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={locked ? "已评价" : "回答萌宠的问题，或解释某个概念…"}
          rows={2}
          disabled={loading || locked}
          readOnly={locked}
          style={{
            flex: 1,
            minWidth: 0,
            padding: "0.5rem 0.85rem",
            border: "1px solid var(--border-color)",
            borderRadius: 6,
            fontSize: "0.92rem",
            resize: "none",
            fontFamily: "inherit",
            background: locked ? "var(--bg-hover, #f5f5f5)" : "var(--bg-card, #fff)",
            color: "var(--text-primary)",
          }}
        />
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <button
            onClick={submit}
            disabled={loading || !input.trim() || locked}
            className="btn-ghost"
            style={{ fontSize: "0.85rem" }}
          >
            发送
          </button>
          <button
            onClick={onEnd}
            disabled={loading || !canEnd}
            title={canEnd ? "完成复习并结算经验" : "至少讲解两次，再评价讲解即可结束"}
            className="btn-ghost"
            style={{ fontSize: "0.8rem" }}
          >
            结束复习
          </button>
        </div>
      </div>
    </div>
  );
}
