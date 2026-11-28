"use client";

import { useEffect, useRef, useState } from "react";
import type { ChatMessage as Message } from "@/lib/types";
import ChatMessage from "@/components/ChatMessage";
import ChatInput from "@/components/ChatInput";
import { STORAGE } from "@/lib/storage-keys";
import RosterPicker from "@/components/RosterPicker";

const chats = { group: "群聊 · 苏格拉底实验室", "private-peer-b": "私信 · 同学乙", "private-peer-a": "私信 · 同学甲" };
type ChatKey = string;
type Mode = "normal" | "explicit";

export default function GroupChatPage() {
  const [active, setActive] = useState<ChatKey>("group");
  const [desktop, setDesktop] = useState(false);
  const [options, setOptions] = useState<Record<string, string>>(chats);
  const [deleted, setDeleted] = useState<string[]>([]);
  useEffect(() => {
    fetch('/api/roster?scope=group').then(r => r.json()).then(async data => {
      if (!data.desktop) return;
      const response = await fetch('/api/characters');
      if (!response.ok) throw new Error('角色读取失败');
      const characters = await response.json();
      setDesktop(true);
      setOptions(Object.fromEntries([['group', '群聊'], ...characters.map((c: {id: string; name: string; deletedAt?: number}) => [`private-${c.id}`, `${c.name} · ${c.id.length === 36 ? c.id.slice(0, 8) : c.id}${c.deletedAt ? '（已删除）' : ''}`])]));
      setDeleted(characters.filter((c: {deletedAt?: number}) => c.deletedAt).map((c: {id: string}) => `private-${c.id}`));
    }).catch(() => setOptions({ group: '角色读取失败，请刷新' }));
  }, []);
  const [modes, setModes] = useState<Record<string, Mode>>({});
  useEffect(() => { try { setModes(JSON.parse(localStorage.getItem(STORAGE.GROUPCHAT_MODES) || "{}")); } catch {} }, []);
  function changeMode(value: Mode) {
    setModes(previous => {
      const next = { ...previous, [active]: value };
      try { localStorage.setItem(STORAGE.GROUPCHAT_MODES, JSON.stringify(next)); } catch {}
      return next;
    });
  }
  const mode = active === "group" ? "normal" : modes[active] || "normal";
  return <div style={{ display: "flex", flexDirection: "column", height: "100dvh", minWidth: 0 }}>
    <header style={{ padding: "0.75rem 1rem", borderBottom: "1px solid var(--border-color)", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
      {desktop ? <select aria-label="选择聊天" value={active} onChange={e => setActive(e.target.value)}>{Object.entries(options).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select> : Object.entries(options).map(([key, label]) => <button key={key} className={key === active ? 'btn-primary' : 'btn-ghost'} aria-pressed={key === active} onClick={() => setActive(key)}>{label}</button>)}
      {active !== "group" && <select aria-label="私聊模式" value={mode} onChange={e => changeMode(e.target.value as Mode)}>
        <option value="normal">普通对话</option><option value="explicit">独立讨论</option>
      </select>}
    </header>
    <Conversation key={active + mode + desktop} active={active} mode={mode} changeMode={changeMode} desktop={desktop} deleted={deleted.includes(active)} />
  </div>;
}

function Conversation({ active, mode, changeMode, desktop, deleted }: { active: ChatKey; mode: Mode; changeMode: (mode: Mode) => void; desktop: boolean; deleted: boolean }) {
  const targetCharacter = desktop ? (active === 'group' ? '' : active.slice('private-'.length)) : active === "private-peer-b" ? "同学乙" : active === "private-peer-a" ? "同学甲" : "";
  const scene = { mode: active === "group" ? "group" : "private", targetCharacter, chatMode: mode };
  const key = active + ":" + mode;
  const [messages, setMessages] = useState<Message[]>([]);
  const [legacy, setLegacy] = useState<Message[]>([]);
  const [reading, setReading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [hidden, setHidden] = useState(0);
  const alive = useRef(true);
  const busy = useRef(false);
  const skip = useRef(false);
  const bottom = useRef<HTMLDivElement>(null);
  const query = new URLSearchParams(scene).toString();

  async function load() {
    setReading(true);
    setError("");
    try {
      const response = await fetch("/api/chat/group?" + query);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "读取对话失败");
      if (alive.current) setMessages(data.messages);
    } catch (e) { if (alive.current) setError((e as Error).message); }
    finally { if (alive.current) setReading(false); }
  }
  useEffect(() => {
    alive.current = true;
    void load();
    try {
      const cached = JSON.parse(localStorage.getItem(STORAGE.GROUPCHAT_MESSAGES) || "{}")[active];
      if (Array.isArray(cached)) setLegacy(cached.filter(m => typeof m?.role === "string" && typeof m?.content === "string"));
    } catch {}
    return () => { alive.current = false; skip.current = true; };
  }, [key]);
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth" }); }, [messages.length]);

  async function send(value: string) {
    if (busy.current) return false;
    if (value.trim() === "正常模式" || value.trim().startsWith("回到正常")) { changeMode("normal"); return true; }
    if (targetCharacter && [`读取${targetCharacter}(2)`, `读取${targetCharacter}（2）`, `${targetCharacter}(2)`, `${targetCharacter}（2）`].includes(value.trim())) { changeMode("explicit"); return true; }
    busy.current = true; setSending(true); setError(""); skip.current = false;
    try {
      const pendingKey = "socratopia-chat-pending:" + key;
      let pending = JSON.parse(localStorage.getItem(pendingKey) || "null");
      if (!pending || pending.message !== value.trim()) pending = { requestId: crypto.randomUUID(), message: value.trim() };
      localStorage.setItem(pendingKey, JSON.stringify(pending));
      const response = await fetch("/api/chat/group", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...scene, ...pending }) });
      const data = await response.json();
      if (!response.ok || !data.saved) throw new Error(data.error || "发送或保存失败，请重试");
      localStorage.removeItem(pendingKey);
      if (!desktop && mode === "explicit" && targetCharacter && !data.replayed && data.messages.filter((m: Message) => m.role === "user").length % 20 === 0) {
        void fetch("/api/milestone", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ character: targetCharacter, recentMessages: data.messages.slice(-40).map((m: Message) => `[${m.role}]: ${m.content}`).join("\n") }) })
          .then(response => { if (!response.ok) throw new Error("关系摘要更新失败，原始对话已保存"); })
          .catch(e => { if (alive.current) setError((e as Error).message); });
      }
      if (alive.current) {
        const replies: Message[] = data.lastTurn.slice(1);
        const base: Message[] = data.messages.slice(0, data.messages.length - replies.length);
        setMessages(base);
        for (let i = 0; i < replies.length && alive.current; i++) {
          if (skip.current) { setMessages(data.messages); break; }
          setMessages([...base, ...replies.slice(0, i + 1)]);
          if (i < replies.length - 1) await new Promise(resolve => setTimeout(resolve, 400));
        }
      }
      return true;
    } catch (e) { if (alive.current) setError((e as Error).message); return false; }
    finally { busy.current = false; if (alive.current) setSending(false); }
  }

  return <>
    {desktop && active === 'group' && <RosterPicker scope="group" disabled={sending} />}
    {deleted && <p role="status">角色已删除，历史记录只读。</p>}
    <div style={{ padding: "0.4rem 1rem", display: "flex", gap: 8, flexWrap: "wrap", fontSize: "0.8rem" }}>
      <span>{reading ? "正在读取记录…" : "对话由服务器保存"}</span>
      <button className="btn-ghost" disabled={sending || reading} onClick={() => setHidden(hidden ? 0 : messages.length)}>{hidden ? "显示历史" : "收起历史"}</button>
      {sending && <button className="btn-ghost" onClick={() => { skip.current = true; }}>立即显示全部</button>}
    </div>
    {error && <div role="alert" style={{ padding: "0.5rem 1rem", color: "#a33" }}>{error}<button className="btn-ghost" disabled={sending} onClick={() => void load()}>重新读取</button></div>}
    <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "1rem", display: "flex", flexDirection: "column", gap: 8 }}>
      {!!legacy.length && <details><summary>旧浏览器记录（只读，可能与服务器记录重复）</summary>{legacy.map((m, i) => <ChatMessage key={i} index={i} role={m.role} content={m.content} compact useMarkdown />)}</details>}
      {messages.slice(hidden).map((m, i) => <ChatMessage key={i} index={i} role={m.role} speakerId={m.speakerId} content={m.content} compact useMarkdown hideName={!desktop && active !== "group"} />)}
      {sending && <div role="status">正在回应…</div>}
      <div ref={bottom} />
    </div>
    <ChatInput draftKey={`chat:${active}${mode === "explicit" ? ":explicit" : ""}`} disabled={deleted || reading || sending || !!error} onSend={send} placeholder={active === "group" ? "输入消息…" : "私密消息…"} />
  </>;
}
