import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ auth: vi.fn(), findUnique: vi.fn() }));
vi.mock("../auth", () => ({ auth: state.auth }));
vi.mock("../db", () => ({ db: { user: { findUnique: state.findUnique } } }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`redirect:${url}`); } }));
import { requirePageUser } from "../require-page-user";

beforeEach(() => {
  vi.clearAllMocks();
  state.auth.mockResolvedValue({ user: { id: "user", role: "ADMIN" } });
  state.findUnique.mockResolvedValue({ role: "USER", disabledAt: null });
});

it("uses the current database role instead of the login snapshot", async () => {
  await expect(requirePageUser()).resolves.toMatchObject({ id: "user", role: "USER" });
  await expect(requirePageUser(true)).rejects.toThrow("redirect:/");
});

it.each([null, { role: "ADMIN", disabledAt: new Date() }])("rejects a deleted or disabled user with an old cookie", async (user) => {
  state.findUnique.mockResolvedValue(user);
  await expect(requirePageUser()).rejects.toThrow("redirect:/login");
});

it("does not hide database failures as login failures", async () => {
  state.findUnique.mockRejectedValue(new Error("database unavailable"));
  await expect(requirePageUser()).rejects.toThrow("database unavailable");
});
