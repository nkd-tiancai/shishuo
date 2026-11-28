import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

const BASE = process.env.E2E_BASE || "http://127.0.0.1:3100";
const describeE2E = process.env.RUN_E2E === "1" ? describe : describe.skip;

function cookieHeader(setCookie: string | null) {
  if (!setCookie) return "";
  return setCookie
    .split(/,(?=\s*[^;]+=)/)
    .map((cookie) => cookie.split(";")[0].trim())
    .filter(Boolean)
    .join("; ");
}

async function register(email: string, password: string, inviteCode: string) {
  const res = await fetch(`${BASE}/api/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "E2E Tester",
      email,
      password,
      inviteCode,
    }),
  });
  const data = await res.json().catch(() => ({}));
  return { res, data };
}

describeE2E("Register auth E2E", () => {
  it("registers, recovers duplicate submit, and logs in", async () => {
    const health = await fetch(`${BASE}/api/health`);
    expect(health.status).toBe(200);

    const email = `e2e-${randomUUID()}@example.com`;
    const password = "abc12345";
    const inviteCode = execFileSync("node", ["scripts/create-invite.mjs", "e2e-register"], {
      cwd: process.cwd(),
      encoding: "utf8",
    }).trim();

    const first = await register(email, password, inviteCode);
    expect(first.res.status).toBe(200);
    expect(first.data.ok).toBe(true);

    const retry = await register(email, password, inviteCode);
    expect(retry.res.status).toBe(200);
    expect(retry.data).toMatchObject({ ok: true, alreadyRegistered: true });

    const csrfRes = await fetch(`${BASE}/api/auth/csrf`);
    const csrfCookie = cookieHeader(csrfRes.headers.get("set-cookie"));
    const { csrfToken } = await csrfRes.json() as { csrfToken: string };

    const loginRes = await fetch(`${BASE}/api/auth/callback/credentials`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Cookie: csrfCookie,
      },
      body: new URLSearchParams({
        csrfToken,
        email,
        password,
        redirect: "false",
        callbackUrl: `${BASE}/`,
      }),
      redirect: "manual",
    });

    expect(loginRes.status).toBe(302);
    expect(loginRes.headers.get("location") || "").toMatch(/^http:\/\/(localhost|127\.0\.0\.1):3100\/?$/);
    expect(loginRes.headers.get("set-cookie") || "").toContain("authjs.session-token");
  }, 20000);
});
