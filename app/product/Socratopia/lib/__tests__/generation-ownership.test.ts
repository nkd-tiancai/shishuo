import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const state = vi.hoisted(() => ({ findFirst: vi.fn(), createJob: vi.fn(), processJob: vi.fn() }));
vi.mock("../require-user", () => ({ requireUser: async () => ({ id: "viewer" }), authErrorResponse: () => null }));
vi.mock("../db", () => ({ db: { sourceDocument: { findFirst: state.findFirst } } }));
vi.mock("../generation-store", () => ({ createJob: state.createJob, processJob: state.processJob }));
import { POST } from "@/app/api/courses/generate/route";
beforeEach(() => { vi.clearAllMocks(); });
it("rejects another user's document before creating or running a job", async () => {
  state.findFirst.mockResolvedValue(null);
  const response = await POST(new NextRequest("http://localhost/api/courses/generate", {
    method: "POST", body: JSON.stringify({ documentId: "foreign-document" }),
  }));
  expect(response.status).toBe(404);
  expect(state.findFirst).toHaveBeenCalledWith({ where: { id: "foreign-document", userId: "viewer" }, select: { id: true } });
  expect(state.createJob).not.toHaveBeenCalled();
  expect(state.processJob).not.toHaveBeenCalled();
});
