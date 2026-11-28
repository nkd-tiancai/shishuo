"use client";
import { useState } from "react";
import { selectedImportText, type ImportPreview } from "@/lib/import-preview";

export default function ImportPreviewPanel({ preview, busy, onConfirm, onCancel }: { preview: ImportPreview; busy: boolean; onConfirm: (sections: string[]) => void; onCancel: () => void }) {
  const [sections, setSections] = useState(["all"]);
  const text = sections.length ? selectedImportText(preview, sections) : "";
  return <section aria-label="教材导入预览" style={{ paddingBlock: 16, borderBlock: "1px solid var(--border-color)", marginBottom: 20 }}>
    <h3 style={{ fontSize: "1rem" }}>{preview.filename} · 待确认</h3>
    <p>目标知识库：{preview.kbName}</p>
    {preview.warnings.map(warning => <p key={warning} role="status" style={{ color: "#986324" }}>{warning}</p>)}
    <fieldset disabled={busy} style={{ border: 0, padding: 0, maxHeight: 220, overflow: "auto" }}>
      <legend>选择授课正文</legend>
      <label style={{ display: "block" }}><input type="checkbox" checked={sections.includes("all")} onChange={event => setSections(event.target.checked ? ["all"] : [])} /> 全文</label>
      {preview.sections.map(section => <label key={section.id} style={{ display: "block" }}><input type="checkbox" checked={sections.includes(section.id)} onChange={event => setSections(current => event.target.checked ? [...current.filter(id => id !== "all"), section.id] : current.filter(id => id !== section.id))} /> {section.title}</label>)}
    </fieldset>
    <p>{preview.note ? "学习主题的已确认笔记片段" : "实际入库正文"} · {text.length.toLocaleString()} 字符</p>
    <pre tabIndex={0} style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 420, overflow: "auto", padding: 12, background: "var(--bg-card)", fontFamily: "inherit", fontSize: "0.9rem" }}>{text || "尚未选择正文"}</pre>
    <div style={{ display: "flex", gap: 12, marginTop: 12 }}><button className="btn-primary" disabled={busy || !text.trim()} onClick={() => onConfirm(sections)}>{busy ? "确认中..." : preview.note ? "确认建立一个学习主题" : "确认并导入"}</button><button className="btn-secondary" disabled={busy} onClick={onCancel}>取消</button></div>
  </section>;
}
