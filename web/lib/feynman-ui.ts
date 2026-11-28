export function removeMessageById<T extends { id: string }>(
  messages: T[],
  id: string
): T[] {
  return messages.filter((message) => message.id !== id);
}

export function eggRewardMessage(
  reward?: { awarded?: boolean; reason?: string }
): string {
  if (reward?.awarded) return "已生成金蛋，奖励已发放";
  if (reward?.reason === "no-pet") {
    return "已生成金蛋；领养萌宠后可获得经验";
  }
  return "已生成金蛋";
}

const pending = new Map<string, { payload: string; id: string }>();
export function pendingFeynmanRequest(scope: string, payload: string): string {
  const key = `socratopia-feynman-pending:${scope}`;
  let old = pending.get(key);
  try { old = JSON.parse(localStorage.getItem(key) || "null") || old; } catch {}
  if (old?.payload === payload && /^[a-zA-Z0-9-]{8,100}$/.test(old.id)) { pending.set(key, old); return old.id; }
  const value = { payload, id: crypto.randomUUID() };
  pending.set(key, value);
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  return value.id;
}
export function finishFeynmanRequest(scope: string, id: string) {
  const key = `socratopia-feynman-pending:${scope}`;
  if (pending.get(key)?.id === id) pending.delete(key);
  try { if (JSON.parse(localStorage.getItem(key) || "null")?.id === id) localStorage.removeItem(key); } catch {}
}
