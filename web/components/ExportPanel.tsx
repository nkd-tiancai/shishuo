"use client";
import { useRef, useState } from "react";
import type { GeneratedDocument, ExportResult, ExportApproval } from "@/lib/obsidian-export";
export default function ExportPanel({ kind, id }: { kind: GeneratedDocument["kind"]; id: string }) {
  const [preview, setPreview] = useState<(GeneratedDocument & { previewId: string }) | null>(null);
  const [destination, setDestination] = useState<{ enabled: boolean; root: string; output: string } | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const running = useRef(false);
  async function run(action: "preview" | "confirm", approval?: ExportApproval) {
    if (running.current) return;
    running.current = true; setBusy(true); setError(""); setResult(null);
    try {
      const response = await fetch("/api/notes/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, kind, id, previewId: preview?.previewId, approval }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || '导出失败，请重试');
      if (action === 'preview' && data.preview?.previewId && typeof data.preview.content === 'string') {
        setPreview(data.preview); setDestination(data.destination || null);
      } else if (action === 'confirm' && ['written', 'unchanged', 'conflict'].includes(data.result?.state) && typeof data.result.relative === 'string') setResult(data.result);
      else throw new Error('未收到有效的导出结果，请重新预览后重试');
    } catch (e) { setError((e as Error).message); }
    finally { running.current = false; setBusy(false); }
  }
  const block = { whiteSpace: "pre-wrap" as const, overflowWrap: "anywhere" as const, maxHeight: 350, overflow: "auto", fontFamily: "inherit", fontSize: "0.85rem" };
  const saved = result?.state === 'written' || result?.state === 'unchanged';
  const fullPath = (relative: string) => destination ? `${destination.root.replace(/[\\/]+$/, '')}/${relative}` : relative;
  const feedback = <div aria-live="polite" style={{ overflowWrap: 'anywhere', marginTop: 8 }}>
    {error && <p role="alert">{error} <a href="/notes">检查笔记连接</a></p>}
    {busy && preview && <p role="status">正在保存，请稍候…</p>}
    {saved && <p role="status">{result.state === 'written' ? '已保存到 Obsidian' : '已有相同内容，未重复创建'}：<br /><code>{fullPath(result.relative)}</code></p>}
  </div>;
  return <section aria-label="导出笔记" style={{ paddingBlock: 12, borderTop: "1px solid var(--border-color)" }}>
    <button className="btn-ghost" disabled={busy} onClick={() => void run("preview")}>{busy ? "处理中..." : "预览 Obsidian 导出"}</button>
    {!preview && feedback}
    {preview && <details open><summary>{preview.title} · 拟导出内容</summary><pre style={block}>{preview.content}</pre>
      <p><a className="btn-secondary" href={`/api/notes/export?previewId=${encodeURIComponent(preview.previewId)}`} download>下载 Markdown 文件</a></p>
      {destination && <p style={{ overflowWrap: 'anywhere' }}>保存目录：<code>{fullPath(destination.output)}</code></p>}
      {destination?.enabled === false && <p role="alert">Obsidian 连接尚未启用。<a href="/notes">前往笔记连接</a>，启用后重新预览；只导出时可不选择任何已有笔记。</p>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}><button className="btn-primary" disabled={busy || saved || destination?.enabled === false} onClick={() => void run("confirm")}>{busy ? '正在保存…' : saved ? '已保存' : '确认导出到专用输出区'}</button><button className="btn-ghost" disabled={busy} onClick={() => { setPreview(null); setResult(null); setError(''); }}>关闭预览</button></div>
      {feedback}
    </details>}
    {result?.state === "conflict" && <div role="alert" style={{ paddingBlock: 12 }}><strong>原输出已被修改或移动，不会覆盖。</strong><p style={{ overflowWrap: 'anywhere' }}>{fullPath(result.relative)}</p><details open><summary>现有版本</summary><pre style={block}>{result.current}</pre></details><details><summary>拟另存的新版本</summary><pre style={block}>{result.proposed}</pre></details><button className="btn-secondary" disabled={busy} onClick={() => void run("confirm", result.approval)}>保留原文件，另存新版本</button></div>}
  </section>;
}
