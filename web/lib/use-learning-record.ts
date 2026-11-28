"use client";

import { useEffect, useRef, useState } from "react";
import type { ChatMessage } from "./types";
import { toast } from "@/components/Toast";
import type { NoteReference } from "./obsidian-store";

interface RecordView {
  materialWarning?: string;
  materialHeading?: string;
  requestIds?: string[];
  messages: ChatMessage[];
  file: string;
  exists: boolean;
  identity: { title: string; source: string; section: string };
}

// The caller keys its session by kind/slug, so late responses never enter another course.
export function useLearningRecord(kind: "classroom" | "paper", slug: string) {
  const [record, setRecord] = useState<RecordView | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<ChatMessage | null>(null);
  const busy = useRef(false);
  const mounted = useRef(true);
  const revision = useRef(0);
  const retry = useRef<{ id: string; message: string; notes?: NoteReference[] } | null>(null);
  const retryKey = `socratopia-pending:${kind}:${slug}`;
  const url = `/api/learning-record?kind=${kind}&slug=${encodeURIComponent(slug)}`;

  function finishDraft(request: { message: string }) {
    const key = `socratopia-draft:${kind === "paper" ? "paper" : "classroom"}:${slug}`;
    try {
      const value = localStorage.getItem(key);
      if (value?.trim() === request.message) {
        localStorage.removeItem(key);
        window.dispatchEvent(new CustomEvent("chat-draft-sent", { detail: { key, value } }));
      }
    } catch {}
  }

  async function refresh() {
    const current = ++revision.current;
    setLoading(true);
    try {
      const response = await fetch(url, { cache: "no-store" });
      const result = await response.json();
      if (current !== revision.current || !mounted.current) return;
      if (!response.ok) throw new Error(result.error || "读取课堂记录失败");
      if (retry.current && result.requestIds?.includes(retry.current.id)) {
        finishDraft(retry.current);
        retry.current = null;
        try { localStorage.removeItem(retryKey); } catch {}
      }
      if (mounted.current) { setRecord(result); setError(""); }
    } catch (error) {
      if (mounted.current && current === revision.current) setError((error as Error).message);
    } finally { if (mounted.current && current === revision.current) setLoading(false); }
  }

  useEffect(() => {
    mounted.current = true;
    try { retry.current = JSON.parse(localStorage.getItem(retryKey) || "null"); } catch {}
    void refresh();
    const onFocus = () => { if (!busy.current) void refresh(); };
    const onSaved = (event: Event) => {
      if ((event as CustomEvent).detail === retryKey && !busy.current) void refresh();
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener("learning-record-saved", onSaved);
    let checks = 0;
    const timer = window.setInterval(() => {
      if (retry.current && !busy.current && checks++ < 20) void refresh();
    }, 3000);
    return () => {
      mounted.current = false;
      revision.current++;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("learning-record-saved", onSaved);
    };
  }, [slug, kind]);

  async function send(message: string, notes: NoteReference[] = []): Promise<boolean> {
    if (busy.current || loading || !record || !message.trim()) return false;
    if (retry.current?.message === message.trim() && JSON.stringify(retry.current.notes || []) !== JSON.stringify(notes)) {
      setError("待重试消息使用了不同的笔记快照。请先重新读取记录确认是否已保存；未保存时需选择原片段再重试。");
      return false;
    }
    busy.current = true;
    revision.current++;
    setSending(true);
    setError("");
    const request = retry.current?.message === message.trim()
      ? retry.current : { id: crypto.randomUUID(), message: message.trim(), notes };
    retry.current = request;
    try { localStorage.setItem(retryKey, JSON.stringify(request)); } catch {}
    setPending({ role: "user", content: request.message, timestamp: Date.now() });
    try {
      const response = await fetch(kind === "classroom" ? "/api/chat" : "/api/chat/paper", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [kind === "classroom" ? "conceptSlug" : "paperSlug"]: slug, message: request.message, requestId: request.id, notes: request.notes || [] }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "发送或保存失败，请重试");
      if (result.warning) toast(result.warning);
      if (mounted.current) setRecord(previous => ({ ...previous, ...result }));
      finishDraft(request);
      window.dispatchEvent(new CustomEvent("learning-record-saved", { detail: retryKey }));
      retry.current = null;
      try {
        if (JSON.parse(localStorage.getItem(retryKey) || "null")?.id === request.id) localStorage.removeItem(retryKey);
      } catch {}
      return true;
    } catch (error) {
      if (mounted.current) setError((error as Error).message);
      else toast("上一课堂未能完成发送，草稿已保留，请返回该课重试");
      return false;
    } finally {
      busy.current = false;
      if (mounted.current) { setSending(false); setPending(null); }
    }
  }

  return { record, messages: [...(record?.messages || []), ...(pending ? [pending] : [])], loading, sending, error, send, refresh, pendingNotes: retry.current?.notes || [] };
}
