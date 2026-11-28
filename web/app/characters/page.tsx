"use client";

import { useState, useEffect, useCallback } from "react";
import { toast } from "@/components/Toast";
import Avatar from '@/app/components/Avatar';

interface Character {
  id?: number | string;
  deletedAt?: number;
  name: string;
  description: string;
  personality: string;
  scenario: string;
  first_message: string;
  is_professor: number;
  mes_example?: string;
}

const EMPTY_FORM: Character = {
  name: "",
  description: "",
  personality: "",
  scenario: "",
  first_message: "",
  is_professor: 0,
};

export default function CharactersPage() {
  const [characters, setCharacters] = useState<Character[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Character | null>(null);
  const [saving, setSaving] = useState(false);

  const loadCharacters = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/characters");
      const data = await res.json();
      if (Array.isArray(data)) {
        setCharacters(data.filter((c: Character) => !c.deletedAt));
      }
    } catch (err) {
      console.error("Failed to load characters:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCharacters();
  }, [loadCharacters]);

  async function handleSave(char: Character) {
    if (!char.name.trim()) {
      toast("名字不能为空");
      return;
    }
    setSaving(true);
    try {
      const method = char.id ? "PUT" : "POST";
      const res = await fetch("/api/characters", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(char),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || "保存失败");
        return;
      }
      setEditing(null);
      loadCharacters();
    } catch {
      toast("保存失败，请重试");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: number | string) {
    if (!confirm("确定删除这个角色？桌面版会保留已有聊天记录。")) return;
    try {
      const res = await fetch(`/api/characters?id=${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        toast(data.error || "删除失败");
        return;
      }
      setCharacters((prev) => prev.filter((c) => c.id !== id));
      toast("已删除", "success");
    } catch {
      toast("删除失败，请重试");
    }
  }

  if (loading) {
    return (
      <div style={{ textAlign: "center", padding: "3rem", color: "var(--text-muted)" }}>
        加载中...
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 720, margin: "0 auto", padding: "2rem 1.25rem" }}>
      {/* Header */}
      <div style={{ marginBottom: "1.5rem" }}>
        <h1 style={{ fontSize: "1.5rem", fontWeight: 700, fontFamily: "var(--font-display)" }}>
          角色创建
        </h1>
        <p style={{ color: "var(--text-secondary)", marginTop: "0.35rem", fontSize: "0.875rem" }}>
          创建你自己的角色。你创建的角色将出现在群聊和私信中。
        </p>
      </div>

      {/* Character list */}
      {characters.length === 0 && !editing && (
        <div style={{ textAlign: "center", padding: "2.5rem", color: "var(--text-muted)", border: "1px dashed var(--border-color)", borderRadius: 8 }}>
          <div style={{ fontSize: "2rem", marginBottom: "0.5rem" }}>🎭</div>
          <p style={{ fontSize: "0.9rem" }}>还没有角色，点击下方按钮创建</p>
        </div>
      )}

      {characters.map((char) => (
        <div
          key={char.id}
          style={{
            border: "1px solid var(--border-color)",
            borderRadius: 8,
            padding: "1rem",
            marginBottom: "0.75rem",
            background: "var(--bg-card)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              {typeof char.id === 'string' && <Avatar name={char.name} speakerId={char.id} />}
              <div style={{ fontWeight: 600, fontSize: "0.95rem" }}>{char.name} {typeof char.id === 'string' && <small>{char.id.length === 36 ? char.id.slice(0, 8) : char.id}</small>}</div>
              {char.description && (
                <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)", marginTop: "0.25rem" }}>
                  {char.description}
                </div>
              )}
              {char.personality && (
                <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: "0.2rem" }}>
                  性格：{char.personality}
                </div>
              )}
            </div>
            <div style={{ display: "flex", gap: "0.35rem", flexShrink: 0 }}>
              <button
                onClick={() => setEditing(char)}
                className="btn-ghost"
                style={{ fontSize: "0.78rem", padding: "0.3rem 0.6rem" }}
              >
                编辑
              </button>
              <button
                onClick={() => char.id && handleDelete(char.id)}
                className="btn-ghost"
                style={{ fontSize: "0.78rem", padding: "0.3rem 0.6rem", color: "#e74c3c" }}
              >
                删除
              </button>
            </div>
          </div>
        </div>
      ))}

      {/* New character button */}
      {!editing && (
        <button
          onClick={() => setEditing({ ...EMPTY_FORM, id: undefined })}
          className="btn-primary"
          style={{ marginTop: "1rem", display: "flex", alignItems: "center", gap: "0.4rem" }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
          </svg>
          新建角色
        </button>
      )}

      {/* Edit / Create form */}
      {editing && (
        <div
          style={{
            border: "1px solid var(--border-color)",
            borderRadius: 8,
            padding: "1.25rem",
            marginTop: "1rem",
            background: "var(--bg-card)",
          }}
        >
          <h3 style={{ fontSize: "1rem", fontWeight: 600, marginBottom: "1rem" }}>
            {editing.id ? "编辑角色" : "新建角色"}
          </h3>

          <div style={{ display: "grid", gap: "0.85rem" }}>
            {editing.mes_example !== undefined && <label>对话示例<textarea value={editing.mes_example} onChange={e => setEditing({ ...editing, mes_example: e.target.value })} style={{ width: '100%', minHeight: 100 }} /></label>}
            {[
              { key: "name", label: "名字", placeholder: "例如：苏格拉底", required: true },
              { key: "description", label: "简介", placeholder: "一句话描述这个角色", required: false },
              { key: "personality", label: "性格", placeholder: "例如：善于追问，温和但严格", required: false },
              { key: "scenario", label: "场景设定", placeholder: "例如：古希腊哲学家，苏格拉底学院", required: false },
              { key: "first_message", label: "开场白", placeholder: "角色说的第一句话，例如：问得好，让我们一起来思考...", required: false },
            ].map(({ key, label, placeholder, required }) => (
              <div key={key}>
                <label style={{ display: "block", fontSize: "0.82rem", marginBottom: "0.3rem", color: "var(--text-secondary)" }}>
                  {label}{required ? " *" : ""}
                </label>
                <input
                  type="text"
                  value={(editing as any)[key]}
                  onChange={(e) => setEditing({ ...editing, [key]: e.target.value })}
                  placeholder={placeholder}
                  style={{
                    width: "100%",
                    padding: "0.5rem 0.7rem",
                    borderRadius: 6,
                    border: "1px solid var(--border-color)",
                    background: "var(--bg-primary)",
                    color: "var(--text-primary)",
                    fontSize: "0.875rem",
                    outline: "none",
                    boxSizing: "border-box",
                  }}
                />
              </div>
            ))}

            {/* Professor toggle */}
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <input
                type="checkbox"
                id="is_professor"
                checked={!!editing.is_professor}
                onChange={(e) => setEditing({ ...editing, is_professor: e.target.checked ? 1 : 0 })}
                style={{ width: 16, height: 16, cursor: "pointer" }}
              />
              <label htmlFor="is_professor" style={{ fontSize: "0.82rem", cursor: "pointer", color: "var(--text-secondary)" }}>
                作为教授角色（优先用于课堂引导）
              </label>
            </div>
          </div>

          <div style={{ marginTop: "1.25rem", display: "flex", gap: "0.5rem" }}>
            <button
              onClick={() => handleSave(editing)}
              className="btn-primary"
              style={{ fontSize: "0.875rem" }}
              disabled={saving}
            >
              {saving ? "保存中..." : "保存"}
            </button>
            <button
              onClick={() => setEditing(null)}
              className="btn-ghost"
              style={{ fontSize: "0.875rem" }}
              disabled={saving}
            >
              取消
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
