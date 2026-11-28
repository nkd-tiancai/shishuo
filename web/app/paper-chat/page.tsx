"use client";

import { useEffect, useRef, useState } from "react";
import ChatMessage from "@/components/ChatMessage";
import ChatInput from "@/components/ChatInput";
import RosterPicker from "@/components/RosterPicker";
import { useLearningRecord } from "@/lib/use-learning-record";

export default function PaperChatPage() {
  const [slug, setSlug] = useState("");
  useEffect(() => {
    const update = () => setSlug(new URLSearchParams(window.location.search).get("slug") || "");
    update();
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);
  return slug ? <PaperSession key={slug} slug={slug} /> : <p style={{ padding: "2rem" }}>请从<a href="/library">知识库</a>选择要精读的论文。</p>;
}

function PaperSession({ slug }: { slug: string }) {
  const { record, messages, loading, sending, error, send, refresh } = useLearningRecord("paper", slug);
  const bottom = useRef<HTMLDivElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const [hiddenBefore, setHiddenBefore] = useState(0);
  useEffect(() => {
    const el = container.current;
    if (el && (el.scrollTop === 0 || el.scrollHeight - el.scrollTop - el.clientHeight < 220)) bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);
  return <div style={{ display: "flex", flexDirection: "column", height: "100vh", minWidth: 0 }}>
    <header style={{ padding: "0.75rem 1.25rem", borderBottom: "1px solid var(--border-color)", background: "var(--bg-header)", display: "flex", gap: "1rem", justifyContent: "space-between" }}>
      <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
        <div style={{ fontFamily: "var(--font-display)", fontWeight: 700 }}>论文精读 · 苏格拉底式伴读</div>
        <div style={{ fontSize: "0.8rem", marginTop: 4 }}>{record?.identity.title || slug}</div>
        <div style={{ fontSize: "0.72rem", marginTop: 4, color: "var(--text-secondary)" }}>
          {loading ? "正在读取论文记录…" : record ? `${record.exists ? "已读取" : "将保存至"}：${record.file}` : "记录读取失败"}
        </div>
        {record?.exists && <div style={{ fontSize: "0.72rem", color: "var(--text-secondary)" }}>已保存 {record.messages.length} 条发言</div>}
      </div>
      <a href="/library" className="btn-ghost" style={{ whiteSpace: "nowrap", alignSelf: "center" }}>知识库</a>
    </header>
    <RosterPicker scope={`paper:${slug}`} disabled={loading || sending} />
    {error && <div role="alert" style={{ padding: "0.7rem 1.25rem", color: "#b33" }}>{error}。草稿会保留。
      <button className="btn-ghost" onClick={() => void refresh()} disabled={sending}>重新读取记录</button>
    </div>}
    {!!record?.messages.length && <button className="btn-ghost" style={{ alignSelf: "flex-start" }} onClick={() => setHiddenBefore(hiddenBefore ? 0 : record.messages.length)}>{hiddenBefore ? "显示已有对话" : "收起已有对话"}</button>}
    <div ref={container} style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "1.25rem", display: "flex", flexDirection: "column", gap: "0.85rem" }}>
      {!loading && !messages.length && <p style={{ color: "var(--text-secondary)" }}>说说你最想理解的问题，或发送“开始精读”，从论文动机开始。</p>}
      {messages.slice(hiddenBefore).map((message, i) => <ChatMessage key={i} role={message.role} speakerId={message.speakerId} content={message.content} index={i} useMarkdown />)}
      {sending && <div role="status" style={{ color: "var(--text-secondary)" }}>导师正在阅读并回应，完成后自动保存…</div>}
      <div ref={bottom} />
    </div>
    <ChatInput key={slug} draftKey={`paper:${slug}`} onSend={send} disabled={loading || sending || !record} placeholder="输入关于这篇论文的问题…" />
  </div>;
}
