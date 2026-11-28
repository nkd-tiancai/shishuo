import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  config: null as any,
  user: { findUnique: vi.fn() },
  check: vi.fn(),
  verify: vi.fn(),
}));
vi.mock("next-auth", async () => {
  const { CredentialsSignin } = await import("@auth/core/errors");
  return { CredentialsSignin, default: (config: unknown) => { state.config = config; return {}; } };
});
vi.mock("next-auth/providers/credentials", () => ({ default: (options: unknown) => options }));
vi.mock("@auth/prisma-adapter", () => ({ PrismaAdapter: () => ({}) }));
vi.mock("../db", () => ({ db: { user: state.user } }));
vi.mock("../rate-limit", () => ({ authLimiter: { check: state.check } }));
vi.mock("../password", () => ({ verifyPassword: state.verify }));
import "../auth";

describe("credential login errors", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.check.mockResolvedValue(true);
    state.user.findUnique.mockResolvedValue({ id: "fixture", email: "fixture@example.invalid", passwordHash: "fixture-hash", disabledAt: null });
    state.verify.mockResolvedValue(true);
  });
  const authorize = (password = "Acceptance7") => state.config.providers[0].authorize({ email: "fixture@example.invalid", password });

  it("returns a CredentialsSignin code for rate limiting", async () => {
    state.check.mockResolvedValue(false);
    await expect(authorize()).rejects.toMatchObject({ type: "CredentialsSignin", code: "rate_limited" });
  });
  it("only reveals disabled status after verifying the password", async () => {
    state.user.findUnique.mockResolvedValue({ id: "fixture", passwordHash: "fixture-hash", disabledAt: new Date() });
    await expect(authorize()).rejects.toMatchObject({ type: "CredentialsSignin", code: "account_disabled" });
    expect(state.verify).toHaveBeenCalled();
  });
  it("treats a wrong password on a disabled account as invalid credentials", async () => {
    state.user.findUnique.mockResolvedValue({ id: "fixture", passwordHash: "fixture-hash", disabledAt: new Date() });
    state.verify.mockResolvedValue(false);
    await expect(authorize("WrongPassword7")).resolves.toBeNull();
  });
});
