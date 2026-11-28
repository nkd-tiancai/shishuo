"use client";

import { CHARACTERS } from "@/lib/types";
import { useState } from 'react';

export default function Avatar({ name, size, speakerId }: { name: string; size?: "sm"; speakerId?: string }) {
  const [failedId, setFailedId] = useState<string>();
  if (speakerId) {
    const colors = ['#37665a', '#865777', '#3b668e', '#846329', '#7c4949'];
    const hash = [...speakerId].reduce((value, c) => (value * 31 + c.charCodeAt(0)) >>> 0, 0);
    return <div title={`${name} · ${speakerId}`} className={size === 'sm' ? 'avatar avatar-sm' : 'avatar'} style={{ background: colors[hash % colors.length], color: '#fff', overflow: 'hidden', position: 'relative' }}>{[...name][0] || '人'}{failedId !== speakerId && <img src={`/api/characters/avatar?id=${encodeURIComponent(speakerId)}`} alt={name} onError={() => setFailedId(speakerId)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}</div>;
  }
  if (name === "user") {
    return (
      <div className={size === "sm" ? "avatar avatar-sm" : "avatar"}
        style={{ background: "var(--accent)" }}>
        我
      </div>
    );
  }
  // Handle multi-professor names like "主讲教师 & 助教"
  const lookupName = name.includes("&") ? name.split("&")[0].trim() : name;
  const char = CHARACTERS.find((c) => c.name === lookupName);
  return (
    <div className={size === "sm" ? "avatar avatar-sm" : "avatar"}
      style={{ background: char?.color ?? "#ccc" }}>
      {char?.initial ?? "?"}
    </div>
  );
}
