"use client";

import Avatar from "@/app/components/Avatar";
import Markdown from "@/app/components/Markdown";

interface ChatMessageProps {
  role: string;
  speakerId?: string;
  content: string;
  index: number;
  useMarkdown?: boolean;
  compact?: boolean;
  hideName?: boolean;
}

function parseAction(content: string): { action: string; dialogue: string } {
  // Match leading (action) or （action）at the start of content
  if (/^[（(]/.test(content)) {
    const stack: string[] = [];
    for (let i = 0; i < content.length; i++) {
      const c = content[i];
      if (c === "(" || c === "（") stack.push(c === "(" ? ")" : "）");
      else if (c === stack[stack.length - 1]) {
        stack.pop();
        if (!stack.length) return { action: content.slice(1, i).trim(), dialogue: content.slice(i + 1).trim() };
      }
    }
  }
  return { action: "", dialogue: content };
}

export default function ChatMessage({ role, speakerId, content, index, useMarkdown, compact, hideName }: ChatMessageProps) {
  const isUser = role === "user";
  const isSystem = role === "system";
  const isCharacter = !isUser && !isSystem;
  const { action, dialogue } = isCharacter ? parseAction(content) : { action: "", dialogue: content };

  if (isSystem) {
    return (
      <div key={index} style={{
        textAlign: "center", padding: "0.35rem 1rem", margin: "0.25rem 0",
        background: "var(--bg-hover)", borderRadius: 6,
        color: "var(--accent)", fontSize: compact ? "0.72rem" : "0.78rem",
        fontWeight: 600, letterSpacing: "0.02em",
      }}>
        {content}
      </div>
    );
  }

  return (
    <div
      className="animate-in"
      style={{
        display: "flex", gap: compact ? "0.4rem" : "0.6rem", alignItems: "flex-start",
        flexDirection: isUser ? "row-reverse" : "row",
      }}
    >
      {!hideName && <Avatar name={role} speakerId={speakerId} size={compact ? "sm" : undefined} />}
      {hideName && <div style={{ width: compact ? 24 : 0 }} />}
      <div style={{ maxWidth: compact ? 360 : 760, minWidth: 0 }}>
        {!hideName && (
          <div style={{
            fontSize: compact ? "0.65rem" : "0.7rem", color: "var(--text-secondary)", marginBottom: 1,
            textAlign: isUser ? "right" : "left", fontWeight: 600,
          }}>
            {isUser ? "我" : role}{speakerId && <span title={speakerId} style={{ marginLeft: 6, fontWeight: 400 }}>· {speakerId.length === 36 ? speakerId.slice(0, 8) : speakerId}</span>}
          </div>
        )}
        <div
          className="msg-bubble"
          style={{
            background: isUser ? "var(--bg-self-msg)" : "var(--bg-card)",
            borderRadius: isUser ? "6px 0 6px 6px" : "0 6px 6px 6px",
            padding: compact ? "0.4rem 0.65rem" : undefined,
            fontSize: compact ? "0.8rem" : undefined,
          }}
        >
          {isCharacter && action ? (
            <>
              <div className="msg-action">{useMarkdown ? <Markdown>{action}</Markdown> : action}</div>
              <div className="msg-dialogue">{useMarkdown ? <Markdown>{dialogue}</Markdown> : dialogue}</div>
            </>
          ) : useMarkdown ? (
            <Markdown>{content}</Markdown>
          ) : (
            content
          )}
        </div>
      </div>
    </div>
  );
}
