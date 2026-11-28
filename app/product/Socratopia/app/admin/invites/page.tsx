import Link from "next/link";
import InviteCreator from "./InviteCreator";
import { listInviteCodes } from "@/lib/admin-invites";
import { requirePageUser } from "@/lib/require-page-user";

export const dynamic = "force-dynamic";

function formatDate(value: Date | null) {
  if (!value) return "-";
  return new Date(value).toLocaleString("zh-CN");
}

function statusText(invite: { usedAt: Date | null; expiresAt: Date | null }) {
  if (invite.usedAt) return "USED";
  if (invite.expiresAt && invite.expiresAt.getTime() < Date.now()) return "EXPIRED";
  return "OPEN";
}

export default async function AdminInvitesPage() {
  await requirePageUser(true);

  const invites = await listInviteCodes();

  return (
    <main className="shell">
      <section className="panel">
        <div className="row page-head" style={{ justifyContent: "space-between" }}>
          <div>
            <p className="eyebrow">Admin</p>
            <h1>邀请码管理</h1>
            <p className="muted">邀请码只在创建时显示一次；列表里只保留状态，不回显原码。</p>
          </div>
          <Link className="button secondary" href="/">返回</Link>
        </div>

        <InviteCreator />

        <div className="card-grid">
          {invites.map((invite) => (
            <div className="card" key={invite.id}>
              <span className="pill">{statusText(invite)}</span>
              <h2 style={{ fontSize: 16 }}>{invite.label || "未命名邀请码"}</h2>
              <p className="muted">创建：{formatDate(invite.createdAt)}</p>
              <p className="muted">过期：{formatDate(invite.expiresAt)}</p>
              <p className="muted">使用：{formatDate(invite.usedAt)}</p>
              <p className="muted">使用者：{invite.usedBy?.email || "-"}</p>
            </div>
          ))}
          {!invites.length && (
            <div className="card">
              <h2 style={{ fontSize: 16 }}>还没有邀请码</h2>
              <p className="muted">创建一个邀请码，再发给想邀请的测试用户。</p>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
