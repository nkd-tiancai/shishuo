import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ provider: vi.fn(), chat: vi.fn() }));
vi.mock("../db", () => ({ db: {} }));
vi.mock("../provider-store", () => ({ getProviderForRole: mocks.provider }));
vi.mock("../llm-client", () => ({ chat: mocks.chat }));
import { analyzeDocumentStructure } from "../course-store";

describe("教材完整性", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.provider.mockResolvedValue(null); });

  it("保留导读、短章节以及第24节之后的全部内容", async () => {
    const source = "导读标记。\n\n" + Array.from({ length: 30 }, (_, i) => `# 第${i + 1}章\n独有标记${i + 1}结束。${i % 2 ? "" : "教材".repeat(80)}`).join("\n\n");
    const lessons = await analyzeDocumentStructure("test-user", source, "book.md");
    const restored = lessons.map(x => x.content).join("\n");
    expect(restored).toContain("导读标记。");
    for (let i = 1; i <= 30; i++) expect(restored).toContain(`独有标记${i}结束。`);
    expect(lessons.length).toBeLessThanOrEqual(24);
  });

  it("长文本不会在24节后丢失尾部", async () => {
    const source = Array.from({ length: 30 }, (_, i) => `段落${i}：${"内容".repeat(500)}尾标记${i}`).join("\n\n");
    const lessons = await analyzeDocumentStructure("test-user", source, "book.txt");
    expect(lessons.some(x => x.content.includes("尾标记29"))).toBe(true);
  });

  it("模型遗漏原文时回退到完整教材拆分", async () => {
    mocks.provider.mockResolvedValue({ baseURL: "https://example.invalid/v1", apiKey: "test", model: "test" });
    mocks.chat.mockResolvedValue(JSON.stringify([{ title: "第一章", content: "只有开头" }]));
    const source = "# 第一章\n只有开头\n\n# 第二章\n必须保留的尾部。";
    const lessons = await analyzeDocumentStructure("test-user", source, "book.md");
    expect(lessons.map(x => x.content).join("\n")).toContain("必须保留的尾部。");
  });
});

describe("Provider URL", () => {
  afterEach(() => vi.unstubAllGlobals());
  it.each(["https://example.invalid/v1", "https://example.invalid/api/paas/v4/"])("使用配置的API根路径: %s", async baseURL => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { testProviderConnection } = await vi.importActual<typeof import("../llm-client")>("../llm-client");
    expect((await testProviderConnection({ baseURL, apiKey: "test", model: "test" })).ok).toBe(true);
    expect(fetchMock.mock.calls[0][0]).toBe(baseURL.replace(/\/+$/, "") + "/models");
  });
});
