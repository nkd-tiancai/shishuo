"use client";

import { useState, useRef, useEffect, ReactNode } from "react";

interface ChatInputProps {
  onSend: (value: string) => boolean | void | Promise<boolean | void>;
  draftKey: string;
  disabled?: boolean;
  placeholder?: string;
  /** Extra buttons rendered after the send button */
  children?: ReactNode;
}

export default function ChatInput({ onSend, disabled, placeholder, children, draftKey }: ChatInputProps) {
  const [value, setValue] = useState("");
  const valueRef = useRef("");
  const sending = useRef(false);
  const isComposingRef = useRef(false);
  const storageKey = `socratopia-draft:${draftKey}`;
  const [storageError, setStorageError] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey) || "";
      valueRef.current = saved;
      setValue(saved);
    } catch { setStorageError(true); }
    const onSent = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (detail.key === storageKey && detail.value === valueRef.current) {
        valueRef.current = "";
        setValue("");
      }
    };
    if (typeof window !== "undefined") window.addEventListener("chat-draft-sent", onSent);
    return () => { if (typeof window !== "undefined") window.removeEventListener("chat-draft-sent", onSent); };
  }, [storageKey]);

  function change(next: string) {
    valueRef.current = next;
    setValue(next);
    try { localStorage.setItem(storageKey, next); setStorageError(false); }
    catch { setStorageError(true); }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (isComposingRef.current || e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!value.trim() || disabled) return;
      void handleSend();
    }
  }

  async function handleSend() {
    if (!valueRef.current.trim() || disabled || sending.current) return;
    sending.current = true;
    const submitted = valueRef.current;
    try {
      const ok = await onSend(submitted);
      if (ok !== false && valueRef.current === submitted) {
        try {
          if (localStorage.getItem(storageKey) === submitted) localStorage.removeItem(storageKey);
        } catch { setStorageError(true); }
        valueRef.current = "";
        setValue("");
      }
    } catch { /* The sender reports the error; keep the draft for retry. */ }
    finally { sending.current = false; }
  }

  return (
    <div style={{
      padding: "0.75rem 1.25rem", borderTop: "1px solid var(--border-color)",
      background: "var(--bg-header)", display: "flex", gap: "0.5rem", flexShrink: 0, flexWrap: "wrap",
    }}>
      <textarea
        className="chat-input"
        value={value}
      onChange={(e) => change(e.target.value)}
        onKeyDown={handleKeyDown}
        onCompositionStart={() => { isComposingRef.current = true; }}
        onCompositionEnd={() => { isComposingRef.current = false; }}
        placeholder={placeholder || "输入消息..."}
        aria-label={placeholder || "输入消息"}
        rows={1}
        style={{ resize: "none", minHeight: 38, maxHeight: 120, flex: "1 1 200px", minWidth: 0 }}
      />
      <button className="btn-primary" onClick={handleSend} disabled={disabled || !value.trim()}>
        发送
      </button>
      {children}
      {storageError && <span role="alert" style={{ fontSize: "0.75rem", color: "#b33" }}>草稿未能保存，请先保持本页打开</span>}
    </div>
  );
}
