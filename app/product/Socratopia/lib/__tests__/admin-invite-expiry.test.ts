import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@/lib/admin-invites", () => ({ createInviteCode: state.create, listInviteCodes: vi.fn() }));
vi.mock("@/lib/require-user", () => ({ requireAdmin: vi.fn(async () => ({ id: "fixture" })), authErrorResponse: () => null }));
import { POST } from "@/app/api/admin/invites/route";

describe("admin invite expiry", () => {
  beforeEach(() => { state.create.mockReset(); state.create.mockResolvedValue({ code: "fixture-only-code" }); });
  it("rejects a past expiry without creating an invite", async () => {
    const response = await POST(new NextRequest("http://localhost:3102/api/admin/invites", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expiresAt: new Date(Date.now() - 1000).toISOString() }),
    }));
    expect(response.status).toBe(400);
    expect(state.create).not.toHaveBeenCalled();
  });
  it("accepts an invite without an expiry", async () => {
    const response = await POST(new NextRequest("http://localhost:3102/api/admin/invites", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
    }));
    expect(response.status).toBe(200);
    expect(state.create).toHaveBeenCalledWith(undefined, null);
  });
});
