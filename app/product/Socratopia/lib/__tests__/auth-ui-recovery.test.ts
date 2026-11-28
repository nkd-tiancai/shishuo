import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  values: [] as any[], cursor: 0,
  signIn: vi.fn(), push: vi.fn(), refresh: vi.fn(), fetch: vi.fn(),
}));
vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useEffect: () => {},
  useState: (initial: unknown) => {
    const index = state.cursor++;
    if (!(index in state.values)) state.values[index] = initial;
    return [state.values[index], (value: any) => {
      state.values[index] = typeof value === "function" ? value(state.values[index]) : value;
    }];
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: state.push, refresh: state.refresh }) }));
vi.mock("next-auth/react", () => ({ signIn: state.signIn }));
vi.mock("next/link", () => ({ default: "a" }));
import InviteCreator from "@/app/admin/invites/InviteCreator";
import LoginPage from "@/app/login/page";
import RegisterPage from "@/app/register/page";

function render(Component: () => unknown): any { state.cursor = 0; return Component(); }
function find(node: any, predicate: (node: any) => boolean): any {
  if (!node || typeof node !== "object") return null;
  if (predicate(node)) return node;
  for (const child of [node.props?.children].flat(Infinity)) {
    const match = find(child, predicate);
    if (match) return match;
  }
  return null;
}
const submit = (tree: any) => find(tree, (node) => node.type === "form").props.onSubmit({ preventDefault() {} });
const submitButton = (tree: any) => find(tree, (node) => node.type === "button" && node.props.type === "submit");

describe("authentication UI network recovery", () => {
  beforeEach(() => {
    state.values = []; state.cursor = 0;
    vi.clearAllMocks();
    vi.stubGlobal("fetch", state.fetch);
  });
  it("retains the last created invite and restores the button after a network failure", async () => {
    state.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ code: "fixture-only-code" }) });
    await submit(render(InviteCreator));
    state.fetch.mockRejectedValueOnce(new TypeError("network unavailable"));
    await submit(render(InviteCreator));
    const tree = render(InviteCreator);
    expect(submitButton(tree).props.disabled).toBe(false);
    expect(find(tree, (node) => node.type === "code").props.children).toBe("fixture-only-code");
    expect(find(tree, (node) => node.props?.className === "error").props.children).toContain("无法连接服务器");
  });
  it("restores the login button and explains a failed network request", async () => {
    state.signIn.mockRejectedValueOnce(new TypeError("network unavailable"));
    await submit(render(LoginPage));
    const tree = render(LoginPage);
    expect(submitButton(tree).props.disabled).toBe(false);
    expect(find(tree, (node) => node.props?.className === "error").props.children).toContain("无法连接服务器");
  });
  it("keeps successful registration distinct from a failed automatic login", async () => {
    find(render(RegisterPage), (node) => node.props?.id === "password").props.onChange({ target: { value: "Acceptance7" } });
    state.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true }) });
    state.signIn.mockRejectedValueOnce(new TypeError("network unavailable"));
    await submit(render(RegisterPage));
    expect(state.push).toHaveBeenCalledWith("/login?registered=1");
    expect(submitButton(render(RegisterPage)).props.disabled).toBe(false);
  });
});
