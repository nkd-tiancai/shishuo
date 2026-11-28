"use client";
import { useState } from 'react';
import type { CardProfile } from '@/lib/character-card';

export default function CharacterCardImport() {
  const [preview, setPreview] = useState<{ id: string; character: CardProfile; warnings: string[] }>();
  const [teacher, setTeacher] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  async function request(body: FormData | string) {
    const response = await fetch('/api/characters/import', { method: 'POST', ...(typeof body === 'string' ? { headers: { 'Content-Type': 'application/json' } } : {}), body });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '角色卡导入失败');
    return data;
  }
  async function choose(file?: File) {
    if (!file) return;
    setBusy(true); setError(''); setDone(''); setPreview(undefined); setTeacher(false);
    try {
      const form = new FormData(); form.set('file', file);
      setPreview(await request(form));
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }
  async function confirm() {
    if (!preview) return;
    setBusy(true); setError('');
    try {
      const result = await request(JSON.stringify({ id: preview.id, teacher }));
      setDone(`已导入「${result.character.name}」`); setPreview(undefined);
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }
  return <section aria-label="酒馆角色卡导入">
    <label>V2 角色卡 <input type="file" accept=".png,.json" disabled={busy} onChange={e => { void choose(e.target.files?.[0]); e.target.value = ''; }} /></label>
    {busy && <p role="status">处理中…</p>}
    {error && <p role="alert">{error}</p>}
    {done && <p role="status">{done} · <a href="/characters">查看角色</a></p>}
    {preview && <div style={{ marginTop: 20 }}>
      {preview.character.avatar && <img src={preview.character.avatar} alt={preview.character.name} style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 8 }} />}
      <h2 style={{ fontSize: '1.2rem' }}>{preview.character.name}</h2>
      <dl style={{ overflowWrap: 'anywhere' }}>{([
        ['description', '简介'], ['personality', '性格'], ['scenario', '场景'], ['first_message', '开场白'], ['mes_example', '对话示例'],
      ] as const).map(([key, label]) => <div key={key}><dt>{label}</dt><dd style={{ margin: '4px 0 16px', whiteSpace: 'pre-wrap', maxHeight: 200, overflow: 'auto' }}>{preview.character[key] || '无'}</dd></div>)}</dl>
      {preview.warnings.map(w => <p key={w} role="note">{w}</p>)}
      <label><input type="checkbox" checked={teacher} disabled={busy} onChange={e => setTeacher(e.target.checked)} />作为老师</label>
      <div style={{ display: 'flex', gap: 12, marginTop: 16 }}>
        <button className="btn-primary" disabled={busy} onClick={() => void confirm()}>确认导入</button>
        <button className="btn-ghost" disabled={busy} onClick={() => setPreview(undefined)}>取消</button>
      </div>
    </div>}
  </section>;
}
