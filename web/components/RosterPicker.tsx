"use client";
import { useEffect, useState } from 'react';
import type { DesktopCharacter } from '@/lib/desktop-characters';

export default function RosterPicker({ scope, disabled = false }: { scope: string; disabled?: boolean }) {
  const [desktop, setDesktop] = useState(false);
  const [characters, setCharacters] = useState<DesktopCharacter[]>([]);
  const [ids, setIds] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const group = scope === 'group';
  useEffect(() => {
    let alive = true;
    fetch(`/api/roster?scope=${encodeURIComponent(scope)}`).then(async r => {
      if (!r.ok) throw new Error('名单读取失败');
      const data = await r.json();
      if (!alive) return;
      setDesktop(data.desktop); setCharacters(data.characters || []);
      setIds((data.roster || []).map((c: DesktopCharacter) => c.id)); setError(data.error || '');
    }).catch(e => { if (alive) setError(e.message); });
    return () => { alive = false; };
  }, [scope]);
  if (!desktop) return error ? <p role="alert">{error}</p> : null;
  const label = (c: DesktopCharacter) => `${c.name} · ${c.id.length === 36 ? c.id.slice(0, 8) : c.id}`;
  async function save() {
    setSaving(true); setError(''); setSaved(false);
    try {
      const response = await fetch('/api/roster', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scope, ids }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '保存失败');
      setSaved(true);
    } catch (e) { setError((e as Error).message); }
    finally { setSaving(false); }
  }
  return <details style={{ padding: '0.5rem 1rem', borderBottom: '1px solid var(--border-color)' }}>
    <summary>{group ? '群聊成员' : '老师与同学'} · {ids.length} 人</summary>
    <fieldset onChange={() => setSaved(false)} disabled={disabled || saving} style={{ border: 0, padding: '0.5rem 0', display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
      {!group && <label>老师 <select aria-label="主讲老师" value={ids[0] || ''} onChange={e => setIds([e.target.value, ...ids.slice(1)])}>
        <option value="">请选择</option>{characters.filter(c => c.is_professor).map(c => <option key={c.id} value={c.id}>{label(c)}</option>)}
      </select></label>}
      {characters.filter(c => group || !c.is_professor).map(c => <label key={c.id}><input type="checkbox" disabled={!group && !ids[0]} checked={ids.includes(c.id)} onChange={e => setIds(e.target.checked ? [...ids, c.id] : ids.filter(id => id !== c.id))} /> {label(c)}</label>)}
      <button className="btn-primary" onClick={() => void save()}>{saving ? '保存中…' : '保存名单'}</button>
      <a href="/characters">管理角色</a>
    </fieldset>
    {error && <p role="alert">{error}</p>}
    {saved && <p role="status">名单已保存</p>}
  </details>;
}
