"use client";

import { useState, useEffect, useCallback } from "react";

interface ToastMessage {
  id: number;
  text: string;
  type: "error" | "success" | "info";
}

let toastId = 0;
const listeners = new Map<symbol, (msg: ToastMessage) => void>();

export function toast(text: string, type: ToastMessage["type"] = "error") {
  const msg: ToastMessage = { id: ++toastId, text, type };
  listeners.forEach((fn) => fn(msg));
}

export default function ToastContainer() {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    const key = Symbol();
    const handler = (msg: ToastMessage) => {
      setToasts((prev) => [...prev, msg]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== msg.id));
      }, 4000);
    };
    listeners.set(key, handler);
    return () => {
      listeners.delete(key);
    };
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div style={{
      position: "fixed", bottom: 24, right: 24, zIndex: 9999,
      display: "flex", flexDirection: "column", gap: "0.5rem",
    }}>
      {toasts.map((t) => (
        <div key={t.id} style={{
          padding: "0.6rem 1rem",
          borderRadius: 8,
          background: t.type === "error" ? "#fef2f2" : t.type === "success" ? "#ecfdf5" : "#eff6ff",
          color: t.type === "error" ? "#991b1b" : t.type === "success" ? "#065f46" : "#1e40af",
          border: `1px solid ${t.type === "error" ? "#fecaca" : t.type === "success" ? "#bbf7d0" : "#bfdbfe"}`,
          fontSize: "0.82rem",
          maxWidth: 340,
          boxShadow: "0 4px 12px rgba(0,0,0,0.12)",
        }}>
          {t.text}
        </div>
      ))}
    </div>
  );
}