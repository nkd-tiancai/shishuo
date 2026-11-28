"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function InviteCreator() {
  const router = useRouter();
  const [label, setLabel] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [createdCode, setCreatedCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function createInvite(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/admin/invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label,
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : undefined,
        }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setError(data.error || "创建失败");
        return;
      }

      setCreatedCode(data.code || "");
      setCopied(false);
      setLabel("");
      setExpiresAt("");
      router.refresh();
    } catch {
      setError(createdCode
        ? "无法连接服务器，请稍后重试；上次创建的邀请码仍保留在下方。"
        : "无法连接服务器，请稍后重试。");
    } finally {
      setBusy(false);
    }
  }

  async function copyCreatedCode() {
    if (!createdCode) return;
    try {
      await navigator.clipboard.writeText(createdCode);
      setCopied(true);
    } catch {
      setError("复制失败，请手动选中邀请码复制");
    }
  }

  return (
    <form className="card stack" onSubmit={createInvite}>
      <div className="row">
        <div className="field" style={{ flex: "1 1 180px" }}>
          <label htmlFor="invite-label">标签</label>
          <input id="invite-label" value={label} onChange={(event) => setLabel(event.target.value)} placeholder="例如：朋友内测" />
        </div>
        <div className="field" style={{ flex: "1 1 180px" }}>
          <label htmlFor="invite-expires">过期时间</label>
          <input id="invite-expires" type="datetime-local" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} />
        </div>
      </div>
      <button className="button" disabled={busy} type="submit">
        {busy ? "创建中..." : "创建邀请码"}
      </button>
      {createdCode && (
        <div className="notice">
          <strong>新邀请码：</strong>
          <code>{createdCode}</code>
          <button className="button secondary" type="button" onClick={copyCreatedCode}>
            {copied ? "已复制" : "复制"}
          </button>
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </form>
  );
}
