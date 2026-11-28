"use client";

import { useState, useEffect, useRef } from "react";

function safeSet(key: string, val: string) {
  try {
    const data = JSON.parse(val).map((provider: Provider) => ({ ...provider, apiKey: "", hasKey: false }));
    localStorage.setItem(key, JSON.stringify(data));
  } catch { /* quota full */ }
}

interface Provider {
  id: string;
  name: string;
  baseURL: string;
  apiKey: string;
  hasKey?: boolean;
  model: string;
  role: "classroom" | "groupchat" | "paper" | "default" | "private" | "feynman" | "practice";
}

const DEFAULT_PROVIDERS: Provider[] = [
  { id: "mx", name: "MiniMax", baseURL: "https://api.minimaxi.com/v1", apiKey: "", model: "MiniMax-M3", role: "default" },
];

const STORAGE_KEY = "socratopia-providers";

export default function SettingsPage() {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [editing, setEditing] = useState<Provider | null>(null);
  const [adding, setAdding] = useState(false);
  const [testResult, setTestResult] = useState<string>("");
  const saving = useRef(false);
  const [desktop, setDesktop] = useState(false);

  useEffect(() => {
    fetch("/api/health").then(r => r.ok ? r.json() : null).then(data => setDesktop(data?.desktop === true)).catch(() => {});
    // The server is authoritative; browser caches never retain credentials.
    const cached = localStorage.getItem(STORAGE_KEY);
    if (cached) safeSet(STORAGE_KEY, cached);
    fetch("/api/providers")
      .then((r) => { if (!r.ok) throw new Error("API 配置读取失败，未覆盖原文件"); return r.json(); })
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          setProviders(data.map((p: any, i: number) => ({
            id: p.id || String(i),
            name: p.name || "Unknown",
            baseURL: p.baseURL || "",
            apiKey: p.apiKey || "",
            hasKey: p.hasKey === true,
            model: p.model || "",
            role: (p.role as Provider["role"]) || "default",
          })));
          safeSet(STORAGE_KEY, JSON.stringify(data));
        } else {
          const saved = localStorage.getItem(STORAGE_KEY);
          if (saved) {
            try { setProviders(JSON.parse(saved)); } catch { setProviders(DEFAULT_PROVIDERS); }
          } else {
            setProviders(DEFAULT_PROVIDERS);
          }
        }
      })
      .catch((error) => {
        setTestResult(error.message || "API 配置读取失败");
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          try { setProviders(JSON.parse(saved)); } catch { setProviders(DEFAULT_PROVIDERS); }
        } else {
          setProviders(DEFAULT_PROVIDERS);
        }
      });
  }, []);

  async function saveToServer(newProviders: Provider[]) {
    // Persist to server-side file so LLM routes can read it
    const response = await fetch("/api/providers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ providers: newProviders }),
    });
    if (!response.ok) throw new Error((await response.json()).error || "保存失败");
  }

  async function save(newProviders: Provider[]) {
    if (saving.current) return false;
    saving.current = true;
    try {
      await saveToServer(newProviders);
      const response = await fetch("/api/providers");
      if (!response.ok) throw new Error("已保存，但读取配置失败，请刷新确认");
      const saved = await response.json();
      setProviders(saved.map((p: Provider, i: number) => ({ ...p, id: p.id || String(i) })));
      safeSet(STORAGE_KEY, JSON.stringify(newProviders));
      setTestResult("设置保存成功");
      return true;
    } catch (error) { setTestResult(`保存失败：${(error as Error).message}`); return false; }
    finally { saving.current = false; }
  }

  async function addProvider(p: Provider) {
    if (await save([...providers, { ...p, id: Date.now().toString(36) }])) setAdding(false);
  }

  async function updateProvider(p: Provider) {
    if (await save(providers.map((x) => (x.id === p.id ? p : x)))) setEditing(null);
  }

  async function deleteProvider(id: string) {
    if (await save(providers.filter((x) => x.id !== id))) setEditing(null);
  }

  async function testConnection(p: Provider) {
    setTestResult("测试中...");
    try {
      const res = await fetch("/api/test-connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: p.id, baseURL: p.baseURL, apiKey: p.apiKey, model: p.model }),
      });
      const data = await res.json();
      setTestResult(data.ok ? `连接成功 — ${data.model || p.model}` : `失败: ${data.error}`);
    } catch {
      setTestResult("测试失败 — 网络错误");
    }
  }

  const roleLabels: Record<string, string> = {
    classroom: "课堂",
    groupchat: "群聊",
    paper: "论文",
    default: "通用",
    private: "私聊",
    feynman: "费曼与萌宠",
    practice: "练习与批改",
  };

  return (
    <div style={{ maxWidth: 680, margin: "2rem auto", padding: "0 1.25rem" }}>
      <h1 style={{ fontFamily: "var(--font-display)", fontStyle: "italic", marginBottom: "0.5rem" }}>设置</h1>
      <p><a href="/notes">Obsidian 知识库授权与笔记关联</a></p>
      <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem", marginBottom: "1.5rem" }}>
        API 提供商管理 — 支持任何兼容 OpenAI 格式的 API
      </p>

      {/* Provider list */}
      <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", marginBottom: "2rem" }}>
        {providers.map((p) => (
          <div key={p.id} style={{
            background: "var(--bg-card)", borderRadius: 8, padding: "0.75rem 1rem",
            border: "1px solid var(--border-color)", display: "flex", alignItems: "center", gap: "0.75rem",
          }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: "0.9rem" }}>{p.name}</div>
              <div style={{ fontSize: "0.72rem", color: "var(--text-secondary)" }}>
                {p.model} · {p.baseURL.replace(/^https?:\/\//, "")}
              </div>
              <div style={{ fontSize: "0.65rem", color: "var(--accent)", marginTop: 2 }}>
                {roleLabels[p.role]}
              </div>
            </div>
            {p.apiKey || p.hasKey ? (
              <div style={{ fontSize: "0.65rem", color: "var(--accent)", background: "var(--bg-hover)", padding: "0.2rem 0.5rem", borderRadius: 99 }}>
                Key 已设
              </div>
            ) : (
              <div style={{ fontSize: "0.65rem", color: "var(--text-muted)" }}>未配置</div>
            )}
            <button className="btn-ghost" onClick={() => setEditing(p)} style={{ fontSize: "0.75rem" }}>编辑</button>
            <button className="btn-ghost" onClick={() => testConnection(p)} style={{ fontSize: "0.75rem" }}>测试</button>
          </div>
        ))}
      </div>

      {testResult && (
        <div style={{
          padding: "0.5rem 0.75rem", borderRadius: 6, marginBottom: "1rem", fontSize: "0.8rem",
          background: testResult.includes("成功") ? "#e8f5e9" : "#fdecea",
          color: testResult.includes("成功") ? "#2e7d32" : "#c0392b",
        }}>
          {testResult}
        </div>
      )}

      <button className="btn-ghost" onClick={() => setAdding(true)} style={{ fontSize: "0.85rem" }}>
        + 添加 API 提供商
      </button>

      {/* Edit/Add modal */}
      {(editing || adding) && (
        <ProviderForm
          desktop={desktop}
          initial={editing || undefined}
          onSave={(p: Provider) => editing ? updateProvider(p) : addProvider(p)}
          onCancel={() => { setEditing(null); setAdding(false); }}
          onDelete={editing ? () => deleteProvider(editing.id) : undefined}
        />
      )}
    </div>
  );
}

function ProviderForm({
  initial, onSave, onCancel, onDelete, desktop,
}: {
  initial?: Provider;
  desktop: boolean;
  onSave: (p: Provider) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const [form, setForm] = useState<Provider>(initial || {
    id: "", name: "", baseURL: "https://api.minimaxi.com/v1", apiKey: "", model: "MiniMax-M3", role: "default",
  });

  return (
    <div style={{
      position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", display: "flex",
      alignItems: "center", justifyContent: "center", zIndex: 100,
    }} onClick={onCancel}>
      <div style={{
        background: "var(--bg-card)", borderRadius: 12, padding: "1.5rem",
        maxWidth: 440, width: "100%", border: "1px solid var(--border-color)",
      }} onClick={(e) => e.stopPropagation()}>
        <h3 style={{ marginBottom: "1rem" }}>{initial ? "编辑" : "添加"} API 提供商</h3>
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          <Input label="名称" value={form.name} onChange={(v) => setForm({ ...form, name: v })} placeholder="MiniMax" />
          <Input label="Base URL" value={form.baseURL} onChange={(v) => setForm({ ...form, baseURL: v })} />
          <Input label="API Key" value={form.apiKey} onChange={(v) => setForm({ ...form, apiKey: v })} type="password" placeholder={form.hasKey ? "已保存，留空保留原密钥" : "sk-..."} />
          <Input label="模型名" value={form.model} onChange={(v) => setForm({ ...form, model: v })} placeholder="MiniMax-M3" />
          <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
            <label style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>用途</label>
            <select
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value as Provider["role"] })}
              style={{ padding: "0.4rem", borderRadius: 6, border: "1px solid var(--border-color)", background: "var(--bg-primary)", color: "var(--text-primary)", fontSize: "0.85rem" }}
            >
              <option value="classroom">课堂（推理/教学）</option>
              <option value="groupchat">{desktop ? "群聊" : "群聊/私信"}</option>
              {desktop && <option value="private">私聊</option>}
              {desktop && <option value="feynman">费曼与萌宠</option>}
              {desktop && <option value="practice">练习与批改</option>}
              <option value="paper">论文精读</option>
              <option value="default">通用</option>
            </select>
          </div>
        </div>
        <div style={{ display: "flex", gap: "0.5rem", marginTop: "1rem", justifyContent: "space-between" }}>
          <div>
            {onDelete && (
              <button className="btn-ghost" onClick={onDelete} style={{ color: "#c0392b", fontSize: "0.8rem" }}>删除</button>
            )}
          </div>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <button className="btn-ghost" onClick={onCancel} style={{ fontSize: "0.8rem" }}>取消</button>
            <button className="btn-ghost" onClick={() => onSave(form)} style={{ fontSize: "0.8rem", fontWeight: 600 }}>保存</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Input({ label, value, onChange, type, placeholder }: {
  label: string; value: string; onChange: (v: string) => void; type?: string; placeholder?: string;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
      <label style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>{label}</label>
      <input
        type={type || "text"} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        style={{ padding: "0.4rem 0.5rem", borderRadius: 6, border: "1px solid var(--border-color)", background: "var(--bg-primary)", color: "var(--text-primary)", fontSize: "0.85rem" }}
      />
    </div>
  );
}
