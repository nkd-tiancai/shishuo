import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  client: null as any,
  afterHash: null as null | (() => Promise<void>),
}));

vi.mock("@/lib/db", () => ({
  db: new Proxy({}, { get: (_target, key) => {
    const value = state.client[key];
    return typeof value === "function" ? value.bind(state.client) : value;
  } }),
}));
vi.mock("@/lib/rate-limit", () => ({ authLimiter: { check: vi.fn(async () => true) } }));
vi.mock("@/lib/user-paths", () => ({ ensureUserDirs: vi.fn(async () => ({})) }));
vi.mock("@/lib/password", () => ({
  hashPassword: vi.fn(async (password: string) => {
    await state.afterHash?.();
    return `test-hash:${password}`;
  }),
  verifyPassword: vi.fn(async (password: string, hash: string) => hash === `test-hash:${password}`),
}));

import { POST } from "@/app/api/register/route";
import { hashToken } from "@/lib/crypto";

const password = "Acceptance7";
function email() { return `fixture-${randomUUID()}@example.invalid`; }
async function newInvite(expiresAt: Date | null = null) {
  const code = randomBytes(18).toString("base64url");
  const record = await state.client.inviteCode.create({ data: { codeHash: hashToken(code), expiresAt } });
  return { code, record };
}
async function register(accountEmail: string, inviteCode: string, accountPassword = password) {
  return POST(new NextRequest("http://localhost:3102/api/register", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: accountEmail, password: accountPassword, inviteCode }),
  }));
}

describe("registration against an isolated SQLite database", () => {
  beforeAll(() => {
    const root = path.resolve(process.env.SOCRATOPIA_TEST_ROOT || "../../../work/restart-2026-09-04");
    mkdirSync(root, { recursive: true });
    const fixture = mkdtempSync(path.join(root, "auth-unit-"));
    const url = `file:${path.join(fixture, "prisma/dev.db").replaceAll("\\", "/")}`;
    execFileSync(process.execPath, [path.resolve("scripts/init-sqlite.mjs")], {
      cwd: fixture, stdio: "pipe", env: { ...process.env, DATABASE_URL: url },
    });
    state.client = new PrismaClient({ datasources: { db: { url } } });
  });
  beforeEach(() => { state.afterHash = null; });
  afterAll(async () => { await state.client?.$disconnect(); });

  it("registers and safely recovers a sequential duplicate", async () => {
    const invite = await newInvite();
    const accountEmail = email();
    expect((await register(accountEmail, invite.code)).status).toBe(200);
    const repeated = await register(accountEmail, invite.code);
    expect(repeated.status).toBe(200);
    expect(await repeated.json()).toMatchObject({ ok: true, alreadyRegistered: true });
    expect((await register(accountEmail, invite.code, "WrongPassword7")).status).toBe(409);
  });

  it("recovers all simultaneous copies of the same registration", async () => {
    const invite = await newInvite();
    const accountEmail = email();
    const responses = await Promise.all(Array.from({ length: 3 }, () => register(accountEmail, invite.code)));
    expect(responses.map((response) => response.status)).toEqual([200, 200, 200]);
    expect(await state.client.user.count({ where: { email: accountEmail } })).toBe(1);
  }, 20000);

  it("allows exactly one claimant and rolls back losing accounts", async () => {
    const invite = await newInvite();
    const emails = [email(), email(), email()];
    const responses = await Promise.all(emails.map((item) => register(item, invite.code)));
    expect(responses.map((response) => response.status).sort()).toEqual([200, 400, 400]);
    expect(await state.client.user.count({ where: { email: { in: emails } } })).toBe(1);
  }, 20000);

  it("returns a conflict for the same email using different simultaneous invites", async () => {
    const invites = await Promise.all([newInvite(), newInvite()]);
    const accountEmail = email();
    const responses = await Promise.all(invites.map((item) => register(accountEmail, item.code)));
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(await state.client.inviteCode.count({ where: { id: { in: invites.map((item) => item.record.id) }, usedAt: { not: null } } })).toBe(1);
  }, 20000);

  it("rechecks expiry after password hashing and rolls back the account", async () => {
    const invite = await newInvite(new Date(Date.now() + 60000));
    const accountEmail = email();
    state.afterHash = async () => {
      await state.client.inviteCode.update({ where: { id: invite.record.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    };
    const response = await register(accountEmail, invite.code);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("过期");
    expect(await state.client.user.count({ where: { email: accountEmail } })).toBe(0);
    expect((await state.client.inviteCode.findUnique({ where: { id: invite.record.id } })).usedAt).toBeNull();
  });

  it("rejects expired and invalid invites without creating accounts", async () => {
    const invite = await newInvite(new Date(Date.now() - 1000));
    expect((await register(email(), invite.code)).status).toBe(400);
    expect((await register(email(), randomBytes(18).toString("base64url"))).status).toBe(400);
  });
});
