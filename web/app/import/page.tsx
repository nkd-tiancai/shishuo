"use client";

import { useState, useEffect } from "react";
import CharacterCardImport from '@/components/CharacterCardImport';

type ImportStatus = "idle" | "parsing" | "preview" | "done" | "error";

interface CharacterPreview {
  name: string;
  description: string;
  personality: string;
  avatar?: string;
}

export default function ImportPage() {
  const [desktop, setDesktop] = useState<boolean | null>(null);
  const [modeError, setModeError] = useState('');
  useEffect(() => { fetch('/api/roster?scope=group').then(r => { if (!r.ok) throw new Error('无法读取角色资料，请修复后刷新重试'); return r.json(); }).then(data => setDesktop(data.desktop === true)).catch(error => setModeError(error.message)); }, []);
  const [tab, setTab] = useState<"character" | "create" | "textbook">("character");
  const [createForm, setCreateForm] = useState({ name: "", desc: "", style: "" });
  const [creating, setCreating] = useState(false);
  const [status, setStatus] = useState<ImportStatus>("idle");
  const [preview, setPreview] = useState<CharacterPreview | null>(null);
  const [message, setMessage] = useState("");
  const [dragOver, setDragOver] = useState(false);

  // ── Character card import ──

  async function parseCharacterCard(file: File) {
    setStatus("parsing");
    try {
      if (file.name.endsWith(".json")) {
        const text = await file.text();
        const json = JSON.parse(text);
        showPreview(json);
      } else if (file.name.endsWith(".png")) {
        // Extract embedded JSON from PNG (SillyTavern format)
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        // Search for "{" in the PNG binary
        let jsonStart = -1;
        for (let i = 0; i < bytes.length - 1; i++) {
          if (bytes[i] === 0x7B) { // '{'
            try {
              const slice = new TextDecoder().decode(bytes.slice(i));
              const end = slice.lastIndexOf("}");
              if (end > 0) {
                const json = JSON.parse(slice.slice(0, end + 1));
                if (json.name || json.description) {
                  showPreview(json);
                  return;
                }
              }
            } catch {}
          }
        }
        throw new Error("PNG 中未找到角色卡数据");
      } else {
        throw new Error("不支持的文件格式，请上传 .png 或 .json");
      }
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "解析失败");
    }
  }

  function showPreview(json: any) {
    setPreview({
      name: json.name || "未命名",
      description: json.description || "",
      personality: json.personality || "",
      avatar: json.avatar || "",
    });
    setStatus("preview");
  }

  async function confirmImport() {
    if (!preview) return;
    setStatus("parsing");

    try {
      const ea = (window as any).electronAPI;
      if (ea?.importCharacter) {
        await ea.importCharacter(preview);
      } else {
        // Web mode: POST to API
        const response = await fetch("/api/characters", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(preview),
        });
        if (!response.ok) throw new Error('导入失败，角色未保存');
      }
      setStatus("done");
      setMessage(`角色「${preview.name}」导入成功`);
      setPreview(null);
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "导入失败");
    }
  }

  // ── File drop ──

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file && tab === "character") {
      parseCharacterCard(file);
    }
  }

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file && tab === "character") {
      parseCharacterCard(file);
    }
  }

  return (
    <div style={{ maxWidth: 640, margin: "3rem auto", padding: "0 1.25rem" }}>
      <h1 style={{ fontFamily: "var(--font-display)", fontStyle: "italic", marginBottom: "0.5rem" }}>
        导入
      </h1>
      <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem", marginBottom: "1.5rem" }}>
        导入角色卡和教材，开始你的学习之旅
      </p>

      {/* Tab switcher */}
      <div style={{ display: "flex", gap: 0, marginBottom: "1.5rem", borderBottom: "1px solid var(--border-color)" }}>
        <button
          onClick={() => setTab("character")}
          style={{
            padding: "0.5rem 1rem", border: "none", background: "none",
            cursor: "pointer", fontSize: "0.9rem", fontWeight: tab === "character" ? 600 : 400,
            borderBottom: tab === "character" ? "2px solid var(--accent)" : "2px solid transparent",
            color: tab === "character" ? "var(--text-primary)" : "var(--text-secondary)",
          }}
        >
          角色卡
        </button>
        <button
          onClick={() => setTab("create")}
          style={{
            padding: "0.5rem 1rem", border: "none", background: "none",
            cursor: "pointer", fontSize: "0.9rem", fontWeight: tab === "create" ? 600 : 400,
            borderBottom: tab === "create" ? "2px solid var(--accent)" : "2px solid transparent",
            color: tab === "create" ? "var(--text-primary)" : "var(--text-secondary)",
          }}
        >
          创建
        </button>
        <button
          onClick={() => setTab("textbook")}
          style={{
            padding: "0.5rem 1rem", border: "none", background: "none",
            cursor: "pointer", fontSize: "0.9rem", fontWeight: tab === "textbook" ? 600 : 400,
            borderBottom: tab === "textbook" ? "2px solid var(--accent)" : "2px solid transparent",
            color: tab === "textbook" ? "var(--text-primary)" : "var(--text-secondary)",
          }}
        >
          教材
        </button>
      </div>

      {tab === "character" && desktop && <CharacterCardImport />}
      {tab === "character" && desktop === null && <p role="status">{modeError || '正在读取角色资料…'}</p>}
      {tab === "character" && desktop === false && (
        <>
          {/* Drag & drop zone */}
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            style={{
              border: `2px dashed ${dragOver ? "var(--accent)" : "var(--border-color)"}`,
              borderRadius: 8, padding: "2rem", textAlign: "center",
              background: dragOver ? "var(--bg-hover)" : "transparent",
              transition: "all 0.2s", marginBottom: "1rem",
            }}
          >
            <p style={{ fontSize: "0.9rem", color: "var(--text-secondary)", marginBottom: "0.5rem" }}>
              拖入角色卡文件（.png / .json）
            </p>
            <p style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginBottom: "1rem" }}>
              支持酒馆（SillyTavern）格式的角色卡
            </p>
            <label className="btn-ghost" style={{ cursor: "pointer", padding: "0.4rem 0.8rem", fontSize: "0.8rem" }}>
              选择文件
              <input type="file" accept=".png,.json" onChange={handleFileSelect} style={{ display: "none" }} />
            </label>
          </div>

          {/* Status */}
          {status === "parsing" && (
            <div style={{ textAlign: "center", padding: "1rem", color: "var(--text-secondary)" }}>
              解析中...
            </div>
          )}

          {/* Preview */}
          {status === "preview" && preview && (
            <div style={{ background: "var(--bg-card)", borderRadius: 8, padding: "1rem", border: "1px solid var(--border-color)" }}>
              <div style={{ display: "flex", gap: "0.75rem", alignItems: "flex-start" }}>
                {preview.avatar && (
                  <img src={preview.avatar} alt="" style={{ width: 64, height: 64, borderRadius: 8, objectFit: "cover" }} />
                )}
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: "1rem", marginBottom: "0.25rem" }}>{preview.name}</div>
                  {preview.personality && (
                    <div style={{ fontSize: "0.8rem", color: "var(--accent)", marginBottom: "0.35rem" }}>{preview.personality}</div>
                  )}
                  <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)", lineHeight: 1.5 }}>
                    {preview.description.slice(0, 200)}{preview.description.length > 200 ? "..." : ""}
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.75rem" }}>
                <button className="btn-ghost" onClick={confirmImport} style={{ fontSize: "0.8rem" }}>
                  确认导入
                </button>
                <button className="btn-ghost" onClick={() => { setStatus("idle"); setPreview(null); }} style={{ fontSize: "0.8rem" }}>
                  取消
                </button>
              </div>
            </div>
          )}

          {status === "done" && (
            <div style={{ textAlign: "center", padding: "1rem", color: "var(--accent)", fontWeight: 600 }}>
              {message}
            </div>
          )}

          {status === "error" && (
            <div style={{ textAlign: "center", padding: "1rem", color: "#c0392b" }}>
              {message}
              <br />
              <button className="btn-ghost" onClick={() => setStatus("idle")} style={{ marginTop: "0.5rem", fontSize: "0.8rem" }}>
                重试
              </button>
            </div>
          )}
        </>
      )}

      {tab === "create" && (
        <>
          <div style={{
            border: "1px solid var(--border-color)", borderRadius: 8, padding: "1.25rem",
            background: "var(--bg-card)",
          }}>
            <h3 style={{ marginBottom: "0.75rem", fontSize: "0.95rem" }}>创建新角色</h3>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              <div>
                <label style={{ fontSize: "0.78rem", color: "var(--text-secondary)", display: "block", marginBottom: "0.2rem" }}>角色名</label>
                <input value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                  placeholder="给你的角色起个名字"
                  style={{ width: "100%", padding: "0.4rem", borderRadius: 6, border: "1px solid var(--border-color)", background: "var(--bg-primary)", color: "var(--text-primary)", fontSize: "0.85rem" }} />
              </div>
              <div>
                <label style={{ fontSize: "0.78rem", color: "var(--text-secondary)", display: "block", marginBottom: "0.2rem" }}>性格关键词</label>
                <input value={createForm.desc} onChange={(e) => setCreateForm({ ...createForm, desc: e.target.value })}
                  placeholder="如：内向但细腻、容易被逗脸红、说话简洁直接"
                  style={{ width: "100%", padding: "0.4rem", borderRadius: 6, border: "1px solid var(--border-color)", background: "var(--bg-primary)", color: "var(--text-primary)", fontSize: "0.85rem" }} />
              </div>
              <div>
                <label style={{ fontSize: "0.78rem", color: "var(--text-secondary)", display: "block", marginBottom: "0.2rem" }}>对话风格 / 背景故事（可选）</label>
                <textarea value={createForm.style} onChange={(e) => setCreateForm({ ...createForm, style: e.target.value })}
                  placeholder="简单描述角色怎么说话、有什么故事..."
                  rows={3}
                  style={{ width: "100%", padding: "0.4rem", borderRadius: 6, border: "1px solid var(--border-color)", background: "var(--bg-primary)", color: "var(--text-primary)", fontSize: "0.85rem", resize: "vertical" }} />
              </div>
            </div>

            <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.75rem" }}>
              <button className="btn-ghost" onClick={async () => {
                if (!createForm.name) return;
                setCreating(true);
                setStatus("parsing");
                try {
                  const prompt = `你是一位角色设计师。根据以下描述，生成一个完整的角色设定，用于AI对话教学系统。

角色名：${createForm.name}
性格关键词：${createForm.desc || "温和、聪明、有点小脾气"}
补充描述：${createForm.style || "无"}

请生成：
- personality: 300字以内的性格描述，有棱角、有成长经历、有看待世界的眼光（不要教学风格设定）
- first_mes: 第一句开场白，50字以内，符合角色性格
- description: 100字以内的外貌和气质描述

返回严格JSON：{"personality":"...", "first_mes":"...", "description":"..."}`;

                  const healthRes = await fetch("/api/health");
                  const health = await healthRes.json();
                  if (!health.checks?.minimaxConfigured) throw new Error("MiniMax API 未配置，请先检查 .env.local");

                  const llmRes = await fetch("/api/generate-character", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ prompt }),
                  });
                  const data = await llmRes.json();
                  if (data.error) throw new Error(data.error);

                  const gen = JSON.parse(data.result.match(/\{[\s\S]*\}/)?.[0] || "{}");
                  showPreview({
                    name: createForm.name,
                    description: gen.description || "",
                    personality: gen.personality || gen.description || "",
                    first_mes: gen.first_mes || "",
                  });
                } catch (err) {
                  setStatus("error");
                  setMessage(err instanceof Error ? err.message : "生成失败");
                }
                setCreating(false);
              }} disabled={creating || !createForm.name} style={{ fontSize: "0.8rem" }}>
                {creating ? "生成中..." : "AI 生成角色"}
              </button>
              <button className="btn-ghost" onClick={() => {
                if (!createForm.name) return;
                showPreview({
                  name: createForm.name,
                  description: createForm.style || "",
                  personality: createForm.desc || "",
                });
              }} disabled={!createForm.name} style={{ fontSize: "0.8rem" }}>
                预览
              </button>
            </div>
          </div>

          {status === "parsing" && (
            <div style={{ textAlign: "center", padding: "1rem", color: "var(--text-secondary)" }}>AI 正在生成角色设定...</div>
          )}
          {status === "error" && (
            <div style={{ textAlign: "center", padding: "1rem", color: "#c0392b" }}>
              {message}
              <button className="btn-ghost" onClick={() => setStatus("idle")} style={{ marginTop: "0.5rem", fontSize: "0.8rem", display: "block", margin: "0.5rem auto 0" }}>重试</button>
            </div>
          )}
        </>
      )}

      {tab === "textbook" && (
        <div style={{
          border: "1px solid var(--border-color)", borderRadius: 8, padding: "2rem", textAlign: "center",
        }}>
          <p style={{ fontSize: "0.9rem", color: "var(--text-secondary)", marginBottom: "0.5rem" }}>
            上传教材到知识库
          </p>
          <p style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginBottom: "1rem" }}>
            支持 MD、TXT、PDF 格式
          </p>
          <a href="/library" style={{
            display: "inline-block",
            padding: "0.5rem 1rem",
            borderRadius: 6,
            background: "var(--accent)",
            color: "#fff",
            textDecoration: "none",
            fontSize: "0.85rem",
            fontWeight: 600,
          }}>
            前往知识库上传
          </a>
          <p style={{ fontSize: "0.72rem", color: "var(--text-muted)", marginTop: "0.75rem" }}>
            在知识库页面拖拽文件即可上传
          </p>
        </div>
      )}
    </div>
  );
}
