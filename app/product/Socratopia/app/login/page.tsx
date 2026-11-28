"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { useEffect, useState } from "react";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [registered, setRegistered] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setRegistered(new URLSearchParams(window.location.search).get("registered") === "1");
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await signIn("credentials", {
        email: email.trim().toLowerCase(),
        password,
        redirect: false,
      });
      if (!result) {
        setError("未能确认登录状态，请重试");
        return;
      }
      if (result.error) {
        const detail = `${result.error} ${"code" in result ? result.code || "" : ""}`.toLowerCase();
        if (detail.includes("rate")) {
          setError("尝试次数过多，请稍后再登录");
        } else if (detail.includes("disabled")) {
          setError("账号已被停用，请联系管理员");
        } else if (detail.includes("configuration") || detail.includes("callback")) {
          setError("登录服务配置异常，请检查服务器日志");
        } else {
          setError("邮箱或密码不正确");
        }
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("无法连接服务器，请稍后重试");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="shell">
      <section className="panel narrow">
        <h1>登录</h1>
        {registered && (
          <div className="notice" role="status">注册成功，请使用刚才的邮箱和密码登录。</div>
        )}
        <form className="stack" onSubmit={submit}>
          <div className="field">
            <label htmlFor="email">邮箱</label>
            <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="password">密码</label>
            <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          {error && <div className="error">{error}</div>}
          <button className="button" disabled={busy} type="submit">
            {busy ? "登录中..." : "登录"}
          </button>
        </form>
        <p className="muted">
          没有账号？ <Link href="/register">使用邀请码注册</Link>
        </p>
      </section>
    </main>
  );
}
